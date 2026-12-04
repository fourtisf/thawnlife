/**
 * Patch a rendered panel in place when only its text or attributes changed, so buttons survive a
 * refresh (a tap whose press and release straddle an `innerHTML` swap is lost). Returns false when
 * the structure changed; the caller then renders from scratch.
 */
export function patchHtml(el: HTMLElement, html: string): boolean {
  if (!el.firstChild) return false;
  const next = document.createElement('template');
  next.innerHTML = html;
  if (!sameShape(el, next.content)) return false;
  sync(el, next.content);
  return true;
}

/** Same tags, same children counts, and canvases unchanged (they hold painted icons). */
function sameShape(a: Node, b: Node): boolean {
  if (a.childNodes.length !== b.childNodes.length) return false;
  for (let i = 0; i < a.childNodes.length; i++) {
    const x = a.childNodes[i]!;
    const y = b.childNodes[i]!;
    if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) return false;
    if (x instanceof HTMLCanvasElement && !sameAttrs(x, y as Element)) return false;
    if (x.nodeType === Node.ELEMENT_NODE && !sameShape(x, y)) return false;
  }
  return true;
}

/** A canvas is the same icon when every attribute the new markup gives it matches (painters add
 *  their own, such as `data-done`). */
function sameAttrs(a: Element, b: Element): boolean {
  for (const at of Array.from(b.attributes)) if (a.getAttribute(at.name) !== at.value) return false;
  return true;
}

function sync(a: Node, b: Node): void {
  for (let i = 0; i < a.childNodes.length; i++) {
    const x = a.childNodes[i]!;
    const y = b.childNodes[i]!;
    if (x.nodeType === Node.TEXT_NODE) {
      if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue;
      continue;
    }
    if (!(x instanceof Element) || !(y instanceof Element)) continue;
    if (!(x instanceof HTMLCanvasElement)) {
      for (const at of Array.from(x.attributes)) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
      for (const at of Array.from(y.attributes))
        if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
      // `disabled` is a property as well as an attribute
      if (x instanceof HTMLButtonElement) x.disabled = y.hasAttribute('disabled');
    }
    sync(x, y);
  }
}
