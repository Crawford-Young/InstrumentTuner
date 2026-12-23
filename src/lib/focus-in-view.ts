/**
 * Focuses an element and scrolls it clear of the sticky header (its scroll margin says how far).
 * focus() alone is not enough: Firefox stays put while any part of the element is on screen, and
 * WebKit scrolls a moment later, unless the page is still moving by then.
 */
export function focusInView(element: HTMLElement): void {
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'nearest' })
}
