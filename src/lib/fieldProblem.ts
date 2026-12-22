/**
 * One way to report "this field is wrong": scroll to it, focus it, outline it in red and put the
 * message right under it. Used for every form: forms that check their own input call
 * `showFieldProblem(id, message)`, and `installFieldProblems()` gives the same treatment to the
 * browser's own checks (required, minimum length, email format), which otherwise show a small
 * grey bubble. See Documentations MD/form-error-highlight.md.
 */

let active: { el: HTMLElement; note: HTMLElement; undo: () => void } | null = null;

export function clearFieldProblem() {
  if (!active) return;
  const { el, note, undo } = active;
  active = null;
  undo();
  note.remove();
  el.removeAttribute("data-problem");
  el.removeAttribute("aria-invalid");
}

/** Marks `target` (an element or its id) as the problem field. Returns false if it is not on the page. */
export function showFieldProblem(target: string | HTMLElement | null | undefined, message: string): boolean {
  clearFieldProblem();
  const el = typeof target === "string" ? document.getElementById(target) : target;
  if (!el) return false;

  // The message goes under the whole field: after the label for a tick box, after a wrapper such as the
  // password box with its show/hide button.
  const wrapper = el.closest("label") ?? (el.parentElement?.classList.contains("relative") ? el.parentElement : el);
  const note = document.createElement("p");
  note.className = "field-problem-text";
  note.id = `${el.id || "field"}-problem`;
  note.setAttribute("role", "alert");
  note.textContent = message;
  wrapper.insertAdjacentElement("afterend", note);

  const previousDescription = el.getAttribute("aria-describedby");
  el.setAttribute("data-problem", "true");
  el.setAttribute("aria-invalid", "true");
  el.setAttribute("aria-describedby", [previousDescription, note.id].filter(Boolean).join(" "));

  // The problem goes away as soon as the person starts correcting it.
  const fixed = () => clearFieldProblem();
  el.addEventListener("input", fixed);
  el.addEventListener("change", fixed);
  active = {
    el,
    note,
    undo: () => {
      el.removeEventListener("input", fixed);
      el.removeEventListener("change", fixed);
      if (previousDescription === null) el.removeAttribute("aria-describedby");
      else el.setAttribute("aria-describedby", previousDescription);
    },
  };

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView?.({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  el.focus?.({ preventScroll: true });
  return true;
}

/** Shows the browser's own form checks (required, too short, wrong email) the same way. Call once at start-up. */
export function installFieldProblems() {
  let handling = false;
  document.addEventListener(
    "invalid",
    (event) => {
      const el = event.target;
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;
      event.preventDefault(); // no grey bubble
      if (handling) return; // several fields can be wrong at once; the first one in the page is shown
      handling = true;
      queueMicrotask(() => (handling = false));
      showFieldProblem(el, el.validationMessage || "Please check this field.");
    },
    true,
  );
}
