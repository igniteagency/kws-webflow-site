export type AssetDimensionEntry = { width: number; height: number } | readonly [number, number];

export interface DeliveryConfig {
  enabled: boolean;
  siteId: string;
  assetDimensions?: Readonly<Record<string, AssetDimensionEntry>>;
}

export const KWS_SITE_ID = '6667ea89d7a7ebd13f0823f6';

export const KWS_ALLOWED_HOSTS = [
  'www.kws.nsw.edu.au',
  'kws.nsw.edu.au',
  'kinross-wolaroi-school.webflow.io',
] as const;

export const DELIVERY_SELECTOR = [
  'img.news-slider_article-item_image',
  'img.cta-cards_main-card_image',
  'img.cta-cards_item-long_image',
  'img.image-parallax_image',
  'img.team_card-image',
  'img.footer-enrol_image_image',
  'img.student-development_image',
  'img.text-testimonial_author-image',
  'img.split-info-slides_slide_image',
  'img.history-timeline_image',
  'img.footer-main_affiliations_images_image',
].join(',');

const discoveryClasses = new Set([
  'news-slider_article-item_image',
  'cta-cards_main-card_image',
  'cta-cards_item-long_image',
  'image-parallax_image',
  'team_card-image',
  'footer-enrol_image_image',
  'student-development_image',
  'text-testimonial_author-image',
  'split-info-slides_slide_image',
  'history-timeline_image',
  'footer-main_affiliations_images_image',
]);

export function getAssetId(source: string): string | null {
  try {
    const url = new URL(source);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const basename = decodeURIComponent(url.pathname.split('/').pop() || '');
    return basename.match(/^([a-f\d]{24})(?=[_.-])/i)?.[1]?.toLowerCase() || null;
  } catch {
    return null;
  }
}

export function resolveDimensions(
  entry: AssetDimensionEntry | undefined
): { width: number; height: number } | null {
  if (!entry) return null;
  const width = Array.isArray(entry) ? entry[0] : (entry as { width: number }).width;
  const height = Array.isArray(entry) ? entry[1] : (entry as { height: number }).height;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    return null;
  return { width, height };
}

/** CSS pixels at 1x; browser srcset selection supplies DPR. Do not multiply by DPR here. */
export function calculateSourceWidth(
  clientWidth: number,
  clientHeight: number,
  boundsWidth: number,
  boundsHeight: number,
  sourceAspectRatio: number,
  zoom = 1,
  objectFit: string = 'cover'
): number | null {
  if (
    ![clientWidth, clientHeight, boundsWidth, boundsHeight, sourceAspectRatio, zoom].every(
      (value) => Number.isFinite(value) && value > 0
    )
  )
    return null;
  const width = Math.max(clientWidth * zoom, boundsWidth);
  const height = Math.max(clientHeight * zoom, boundsHeight);
  const needed =
    objectFit === 'contain'
      ? Math.min(width, height * sourceAspectRatio)
      : Math.max(width, height * sourceAspectRatio);
  return Math.ceil(needed - 1e-9);
}

export function isDeliveryEnabled(
  config: DeliveryConfig | undefined,
  siteId: string | undefined,
  hostname: string
): config is DeliveryConfig {
  return (
    config?.enabled === true &&
    config.siteId === KWS_SITE_ID &&
    siteId === KWS_SITE_ID &&
    (KWS_ALLOWED_HOSTS as readonly string[]).includes(hostname)
  );
}

function getRoleZoom(img: HTMLImageElement): number {
  if (img.matches('img.cta-cards_item-long_image')) return 1.35;
  if (img.matches('img.cta-cards_main-card_image')) return 1.1;
  return 1;
}

const originalSizes = new WeakMap<HTMLImageElement, string | null>();
const preparedImages = new WeakMap<
  HTMLImageElement,
  {
    config: DeliveryConfig;
    source: string;
    srcset: string;
    dimensions: { width: number; height: number } | null;
    valid: boolean;
  }
>();

function restoreImageSizes(img: HTMLImageElement): false {
  if (originalSizes.has(img)) {
    const original = originalSizes.get(img);
    if (original === null) img.removeAttribute('sizes');
    else if (original !== undefined) img.setAttribute('sizes', original);
    img.removeAttribute('data-kws-original-sizes');
    originalSizes.delete(img);
  }
  return false;
}

function isElementVisibleForSizing(img: HTMLImageElement, win: Window): boolean {
  if (!img.getClientRects().length) return false;
  if (typeof img.checkVisibility === 'function') {
    // Omit checkOpacity and checkVisibilityCSS so GSAP autoAlpha:0 / scroll-fade images
    // (opacity:0 + visibility:hidden, with intact layout boxes) keep accurate sizes instead
    // of reverting to 100vw and triggering a duplicate full-res download.
    return img.checkVisibility();
  }
  const style = win.getComputedStyle?.(img);
  if (style && style.display === 'none') return false;
  return true;
}

function prepareImageUpdate(
  img: HTMLImageElement,
  config: DeliveryConfig,
  defaultDims: Readonly<Record<string, AssetDimensionEntry>> | undefined,
  win: Window
): () => boolean {
  const source = img.getAttribute('src') || '';
  const srcset = (img.getAttribute('srcset') || '').trim();
  let prepared = preparedImages.get(img);
  if (!prepared || prepared.config !== config || prepared.source !== source || prepared.srcset !== srcset) {
    const id = getAssetId(source);
    const dims = id
      ? resolveDimensions(config.assetDimensions?.[id] ?? defaultDims?.[id])
      : null;
    const valid =
      !!srcset &&
      srcset
        .split(',')
        .every((candidate) => /^\s*https?:\/\/\S+\s+[1-9]\d*w\s*$/.test(candidate)) &&
      !/\.(?:avif|svg)(?:[?\s,#]|$)/i.test(srcset) &&
      !/\.(?:avif|svg)(?:[?#]|$)/i.test(source) &&
      !!dims;
    prepared = { config, source, srcset, dimensions: dims, valid };
    preparedImages.set(img, prepared);
  }

  const { dimensions, valid } = prepared;
  if (
    !img.matches(DELIVERY_SELECTOR) ||
    img.getAttribute('loading') !== 'lazy' ||
    !valid ||
    !dimensions ||
    img.closest('dialog, [hidden], [aria-hidden="true"], [data-lightbox-image-list]')
  )
    return () => restoreImageSizes(img);

  // Keep heroes, headers, and modal/lightbox descendants native.
  for (let element: Element | null = img; element; element = element.parentElement) {
    const cls = element.getAttribute('class') || '';
    if (
      element.tagName === 'HEADER' ||
      /(?:^|[\s_-])(hero|header|lightbox-modal|why-kws-hero)(?:$|[\s_-])/i.test(cls)
    )
      return () => restoreImageSizes(img);
  }

  // If transiently unlaid-out (e.g. display:none tab/drawer), keep existing sizes rather than
  // reverting to 100vw and triggering a duplicate full-res download on re-entry.
  if (!isElementVisibleForSizing(img, win)) return () => false;

  const bounds = img.getBoundingClientRect();
  const computedFit = win.getComputedStyle?.(img)?.objectFit || 'cover';
  const objectFit = computedFit === 'contain' ? 'contain' : 'cover';
  const width = calculateSourceWidth(
    img.clientWidth,
    img.clientHeight,
    bounds.width,
    bounds.height,
    dimensions.width / dimensions.height,
    getRoleZoom(img),
    objectFit
  );
  if (width === null) return () => false;
  const sizes = `${width}px`;
  if (img.getAttribute('sizes') === sizes) return () => true;

  return () => {
    if (!originalSizes.has(img)) {
      const original = img.getAttribute('sizes');
      originalSizes.set(img, original);
      img.setAttribute('data-kws-original-sizes', original ?? '(absent)');
    }
    img.setAttribute('sizes', sizes);
    return true;
  };
}

export function updateImageSizes(
  img: HTMLImageElement,
  config: DeliveryConfig,
  defaultDims?: Readonly<Record<string, AssetDimensionEntry>>,
  win: Window = globalThis.window
): boolean {
  return prepareImageUpdate(img, config, defaultDims, win)();
}

export type DeliveryWindow = Window &
  Pick<typeof globalThis, 'MutationObserver' | 'ResizeObserver'> & {
    KWS_IMAGE_DELIVERY?: DeliveryConfig;
    KWS_IMAGE_DELIVERY_STOP?: () => void;
  };

/** Call synchronously from site <head>, before Webflow ready/DOMContentLoaded. */
export function installResponsiveDelivery(
  win: DeliveryWindow,
  doc: Document,
  defaultDims?: Readonly<Record<string, AssetDimensionEntry>>
): (() => void) | undefined {
  const config = win.KWS_IMAGE_DELIVERY;
  if (
    !isDeliveryEnabled(config, doc.documentElement.dataset.wfSite, win.location.hostname) ||
    !win.MutationObserver ||
    !win.ResizeObserver
  )
    return;
  if (win.KWS_IMAGE_DELIVERY_STOP) return win.KWS_IMAGE_DELIVERY_STOP;

  const images = new Set<HTMLImageElement>();
  const dirty = new Set<HTMLImageElement>();
  let frame: number | undefined;
  let stopped = false;

  const applyBatch = (batch: Set<HTMLImageElement>) => {
    const updates = [...batch].map((img) => {
      if (!img.isConnected) {
        images.delete(img);
        dirty.delete(img);
        resize.unobserve(img);
        return () => restoreImageSizes(img);
      }
      return prepareImageUpdate(img, config, defaultDims, win);
    });
    updates.forEach((apply) => apply());
  };

  const schedule = () => {
    if (stopped || !dirty.size || frame !== undefined) return;
    frame = win.requestAnimationFrame(() => {
      if (stopped) return;
      frame = undefined;
      const batch = new Set(dirty);
      dirty.clear();
      applyBatch(batch);
    });
  };

  const resize = new win.ResizeObserver((entries) => {
    if (stopped) return;
    entries.forEach(({ target }) => {
      if (images.has(target as HTMLImageElement)) dirty.add(target as HTMLImageElement);
    });
    schedule();
  });

  const markAffected = (target: Node) => {
    images.forEach((img) => {
      for (let node: Node | null = img; node; node = node.parentElement) {
        if (node === target) {
          dirty.add(img);
          break;
        }
      }
    });
  };

  const scan = (node: Node, first: Set<HTMLImageElement>) => {
    if (node.nodeType !== 1) return;
    const element = node as Element;
    markAffected(node);
    const candidates = Array.from(element.querySelectorAll<HTMLImageElement>(DELIVERY_SELECTOR));
    if (element.matches(DELIVERY_SELECTOR) || images.has(element as HTMLImageElement))
      candidates.unshift(element as HTMLImageElement);
    candidates.forEach((img) => {
      if (img.closest('dialog')) {
        restoreImageSizes(img);
        return;
      }
      if (!images.has(img)) {
        images.add(img);
        resize.observe(img);
        first.add(img);
      } else dirty.add(img);
    });
  };

  const mutation = new win.MutationObserver((records) => {
    if (stopped) return;
    const first = new Set<HTMLImageElement>();
    const discoveryRoots = new Set<Node>();
    let changedChildren = false;
    records.forEach((record) => {
      if (record.type === 'childList') {
        changedChildren = true;
        record.addedNodes.forEach((node) => discoveryRoots.add(node));
      } else {
        const target = record.target as Element;
        if (record.attributeName === 'class') {
          const oldClasses = new Set((record.oldValue || '').split(/\s+/));
          // Use getAttribute('class') so animated SVG descendants never throw.
          const currentClass = target.getAttribute('class') || '';
          if (
            currentClass
              .split(/\s+/)
              .some((name) => discoveryClasses.has(name) && !oldClasses.has(name))
          )
            discoveryRoots.add(target);
        }
        markAffected(record.target);
      }
    });
    discoveryRoots.forEach((node) => {
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        if (discoveryRoots.has(parent)) return;
      }
      scan(node, first);
    });
    if (changedChildren)
      images.forEach((img) => {
        if (!img.isConnected) {
          restoreImageSizes(img);
          resize.unobserve(img);
          images.delete(img);
          dirty.delete(img);
          first.delete(img);
        }
      });
    // First candidates must be updated synchronously before the next paint.
    first.forEach((img) => dirty.delete(img));
    applyBatch(first);
    schedule();
  });

  mutation.observe(doc.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: ['src', 'srcset', 'loading', 'class', 'hidden', 'style', 'aria-hidden'],
  });

  const first = new Set<HTMLImageElement>();
  scan(doc.documentElement, first);
  applyBatch(first);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
    dirty.clear();
    mutation.disconnect();
    resize.disconnect();
    images.forEach(restoreImageSizes);
    images.clear();
  };
  win.KWS_IMAGE_DELIVERY_STOP = stop;
  return stop;
}
