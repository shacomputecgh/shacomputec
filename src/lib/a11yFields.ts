/**
 * Some forms write a label and its box as two neighbours inside `.field`
 * instead of using the Field component. This joins them with `for` and `id`,
 * so a screen reader reads the name of each box and a click on the label
 * focuses the box. It also runs again when a new page opens.
 */
let counter = 0;

function joinFields(root: ParentNode) {
  const fields = root instanceof Element && root.matches(".field") ? [root] : root.querySelectorAll(".field");
  fields.forEach((field) => {
    const label = field.querySelector<HTMLLabelElement>(":scope > label");
    if (!label) return;
    const control = field.querySelector(
      ":scope > input:not([type='hidden']):not([type='checkbox']):not([type='radio']), :scope > select, :scope > textarea"
    ) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
    if (!control) return;
    if (label.htmlFor && control.id === label.htmlFor) return;
    if (control.id) {
      if (!label.htmlFor) label.htmlFor = control.id;
      return;
    }
    if (label.htmlFor) {
      control.id = label.htmlFor;
      return;
    }
    counter += 1;
    const id = `field-${counter}`;
    control.id = id;
    label.htmlFor = id;
  });
}

export function initFieldLabels() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const start = () => {
    if (!document.body) return;
    joinFields(document.body);
    let pending = false;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      window.setTimeout(() => {
        pending = false;
        joinFields(document.body);
      }, 0);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
}
