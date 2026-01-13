/**
 * Independent file for the policies page
 */

window.Webflow ||= [];
window.Webflow.push(() => {
  setTimeout(() => {
    const elList = document.querySelectorAll('[data-order]');
    const parentEl = document.querySelector('.policies_card-wrapper[fs-cmscombine-element="list"]');

    if (!parentEl) return;

    const sortedItems = Array.from(elList).sort((a, b) => {
      const orderA = parseInt(a.getAttribute('data-order') || '0') || 0;
      const orderB = parseInt(b.getAttribute('data-order') || '0') || 0;
      return orderA - orderB;
    });

    sortedItems.forEach((item) => {
      parentEl.appendChild(item);
    });
  }, 100);
});
