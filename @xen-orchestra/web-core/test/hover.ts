export function hover(target: Element) {
  target.dispatchEvent(new MouseEvent('mouseenter'))
}
