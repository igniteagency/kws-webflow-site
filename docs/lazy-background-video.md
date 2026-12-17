# Scoped Lazy Background Video (`lazy-background-video`)

Defers below-the-fold `.halftone_video.w-background-video` elements on Kinross Wolaroi School so they download **0 video bytes** until a visitor scrolls within `400px` of the banner, while keeping posters visible immediately and leaving above-the-fold hero videos (`.hero_bg_graphic`) completely untouched.

## Behaviour

- Runs synchronously from site `<head>` via `MutationObserver` to strip `<source src>` and `autoplay` and set `preload="none"` before browser media fetch begins.
- Activates playback via `IntersectionObserver` (`rootMargin: '400px 0px'`) and pauses when scrolled offscreen or when the browser tab is hidden.
- Respects `prefers-reduced-motion: reduce` and `navigator.connection.saveData` (remains poster-only).
- Strictly gated on `window.KWS_LAZY_VIDEO.enabled === true`, `siteId === '6667ea89d7a7ebd13f0823f6'`, and KWS hostnames.

## Install snippet (site `<head>`, held until approved)

```html
<!-- Scoped reversible lazy halftone background video (set enabled:false + publish to disable) -->
<script>
  window.KWS_LAZY_VIDEO = {
    enabled: true,
    siteId: '6667ea89d7a7ebd13f0823f6'
  };
</script>
<script src="https://cdn.jsdelivr.net/gh/igniteagency/kws-webflow-site@<COMMIT_SHA>/dist/components/independent/lazy-background-video.js"></script>
```

## Instant rollback

- Runtime (DevTools): `window.KWS_LAZY_VIDEO_STOP?.()` restores all original `<source src>` and attributes immediately.
- Site-wide: set `enabled: false` in the `<head>` config block (or remove the snippet) and republish.
