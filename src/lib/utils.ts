export { cn } from "cn";

/** Middle of an element in viewport pixels. */
export function centerOf(element: Element) {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}
