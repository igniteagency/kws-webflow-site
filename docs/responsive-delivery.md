# Kinross Wolaroi School Responsive Image Delivery

## Scope

`src/components/independent/responsive-delivery.ts` builds to `dist/components/independent/responsive-delivery.js` and runs synchronously from Webflow Site Settings -> Custom Code -> `<head>`, immediately after `window.KWS_IMAGE_DELIVERY` is assigned.

Do not queue it via `window.JS_SCRIPTS` or import it into `global.ts`: accurate `sizes` hints must be written synchronously before lazy images trigger their first network request.

## Site and host guard

Execution fails closed unless:

- `window.KWS_IMAGE_DELIVERY?.enabled === true`
- `window.KWS_IMAGE_DELIVERY.siteId === '6667ea89d7a7ebd13f0823f6'`
- `document.documentElement.dataset.wfSite === '6667ea89d7a7ebd13f0823f6'`
- `window.location.hostname` is `www.kws.nsw.edu.au`, `kws.nsw.edu.au`, or `kinross-wolaroi-school.webflow.io`

## Approved roles and exclusions

Targets only lazy `srcset` raster images matching verified card, parallax-block, team, timeline, testimonial, and footer roles (`DELIVERY_SELECTOR`), using verified natural aspect ratios from `src/utils/responsive-delivery-dims.ts` (mirrored in `config/responsive-delivery.production.json`).

- Accounts for `object-fit: cover` (`max(w, h * aspect)`) and `object-fit: contain` (`min(w, h * aspect)`).
- Protects hover expansion on `cta-cards_item-long_image` (1.35x) and `cta-cards_main-card_image` (1.1x).
- Leaves heroes (`hero_bg_graphic`, `why-kws-hero_bg-image-layer`), `<header>`, `<dialog>`, `[data-lightbox-image-list]`, non-lazy images, SVG/AVIF assets, and unknown future asset IDs untouched (native delivery).
- Never fabricates CDN width suffixes or mutates `srcset`.

## Rollback / Off controls

- **Persistent:** Set `enabled: false` in the Webflow `<head>` `window.KWS_IMAGE_DELIVERY` snippet, save, and publish.
- **Current page (console):** Run `window.KWS_IMAGE_DELIVERY_STOP?.();` to disconnect observers and restore original `sizes` attributes.
