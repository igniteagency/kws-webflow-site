import { installResponsiveDelivery } from '$utils/responsive-delivery';
import { KWS_ASSET_DIMENSIONS } from '$utils/responsive-delivery-dims';

// Independent synchronous <head> component: intentionally not queued via window.JS_SCRIPTS.
installResponsiveDelivery(window, document, KWS_ASSET_DIMENSIONS);
