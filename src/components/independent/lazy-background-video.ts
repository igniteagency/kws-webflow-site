import { installLazyBackgroundVideo, type LazyVideoWindow } from '$utils/lazy-background-video';

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  installLazyBackgroundVideo(window as LazyVideoWindow, document);
}
