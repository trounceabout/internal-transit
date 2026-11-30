// shortcuts.ts — one global keyboard listener for the whole site.
//
// Instead of each page registering its own key handlers, buttons declare
// their key with a `data-shortcut` attribute (see ActionButton.astro). When
// a key is pressed we look for a matching element on the *current* page and
// click it. Because it looks at the live DOM on every keypress, it keeps
// working across client-side navigations with no re-binding.
//
// The same file also moves focus between the page's action buttons (arrow keys,
// mouse movement, and focusing the page's first button on load). The focused
// button is the filled one — see ActionButton.astro.
//
// Tab and Shift+Tab are left to the browser: this file never moves focus in
// response to them, and it avoids grabbing focus back right after one.

// Maps KeyboardEvent.key (lowercased) to the data-shortcut value.
const KEY_ALIASES: Record<string, string> = {
  escape: "esc",
};

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return (
    el.isContentEditable ||
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT"
  );
}

// Links, buttons, and anything acting as a button (role="button", such as the
// lightbox's image and loop triggers). All of them handle Enter themselves.
function isInteractiveTarget(el: EventTarget | null): boolean {
  return (
    el instanceof HTMLElement &&
    el.closest('a, button, [role="button"]') !== null
  );
}

// Which way each arrow key moves through the buttons. Down and Right both go
// forward and Up and Left both go back, so the Overview's vertical menu and the
// horizontal bottom bar behave as one list.
const ARROW_STEP: Record<string, number> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

function modalIsOpen(): boolean {
  return (
    document.querySelector('[aria-modal="true"][aria-hidden="false"]') !== null
  );
}

// On a case study the action buttons only drive the page while the Overview is
// showing; past it the page is for reading, so arrow keys scroll and a leftover
// focused button is left alone.
function actionFocusIsLive(): boolean {
  const { page, section } = document.body.dataset;
  return !(page === "case-study" && section !== "overview");
}

// Every action button the visitor can currently see and reach, in page order
// (the Overview menu first, then the bottom bar).
function visibleActionButtons(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(".action-button")].filter(
    (el) =>
      !el.closest("[hidden]") && getComputedStyle(el).visibility !== "hidden",
  );
}

function isInView(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.bottom > 0 && rect.top < window.innerHeight;
}

// True when nothing in particular has keyboard focus (focus is on the page
// itself), as opposed to sitting on a link, button or field.
//
// Focus left over on a persisted element (the header, the Projects icon bar)
// by a MOUSE click doesn't count: clicking such a link focuses it, Astro keeps
// that focus through the page swap, and it would otherwise stop the new page's
// default action from being focused. Keyboard focus (:focus-visible) does count.
function nothingFocused(): boolean {
  const active = document.activeElement;
  if (
    !active ||
    active === document.body ||
    active === document.documentElement
  ) {
    return true;
  }
  return (
    active.closest("[data-astro-transition-persist]") !== null &&
    !active.matches(":focus-visible")
  );
}

// Focus the page's `autofocus` button so it starts out filled. Skipped if
// something else already has focus. On a case study it's also skipped when the
// button is scrolled out of view (a reload partway down the page), where a
// hidden focus would just swallow the arrow keys. The Projects page doesn't
// need that check: it always loads at the top, and its action bar can sit below
// the fold on a short window.
function focusDefaultAction() {
  if (!nothingFocused()) return;
  const target = visibleActionButtons().find((el) =>
    el.hasAttribute("data-autofocus"),
  );
  if (!target) return;
  if (document.body.dataset.page === "case-study" && !isInView(target)) return;
  target.focus({ preventScroll: true });
}

export function initShortcuts() {
  // Module scripts only run once per full page load, but guard anyway so a
  // second import can never stack two listeners (which would double-click).
  const w = window as unknown as { __shortcutsBound?: boolean };
  if (w.__shortcutsBound) return;
  w.__shortcutsBound = true;

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.repeat) return;
    // Leave browser/OS shortcuts (Cmd+W, Ctrl+X ...) alone.
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isTypingTarget(event.target)) return;
    // While a modal dialog (e.g. the lightbox) is open, keys belong to it:
    // Esc should close the dialog, not trigger the page's "Back" action.
    if (modalIsOpen()) return;

    const raw = event.key.toLowerCase();
    const key = KEY_ALIASES[raw] ?? raw;

    // A focused link/button already "clicks" itself on Enter, so firing our
    // handler too would trigger the action twice.
    if (key === "enter" && isInteractiveTarget(event.target)) return;

    // Several buttons can share a key across a page's different states (e.g.
    // case-study actions that swap per section), so take the first one that
    // isn't hidden.
    const target = [
      ...document.querySelectorAll<HTMLElement>(
        `[data-shortcut="${CSS.escape(key)}"]`,
      ),
    ].find(
      // Skip hidden elements, and anything inside a closed dialog (such as the
      // lightbox's own Esc "Close" button, which must not steal Esc from "Back").
      (el) => !el.closest("[hidden]") && !el.closest('[aria-hidden="true"]'),
    );
    if (!target) return;

    event.preventDefault();
    target.click();
  });

  // The action button that most recently had focus, so an arrow key can bring
  // it back after focus has been lost (see below). Cleared on every page load,
  // because navigating replaces the buttons.
  let lastAction: HTMLElement | null = null;
  document.addEventListener("focusin", (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      ".action-button",
    );
    if (button) lastAction = button;
  });

  // When Tab was last pressed. Right after one, an action button losing focus
  // without a new target means the visitor is tabbing out of the page (to the
  // browser's own UI), so we must not pull focus back to it.
  let lastTabAt = -Infinity;
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Tab") lastTabAt = performance.now();
    },
    true,
  );

  // Which button an arrow key should bring back: the last one that had focus,
  // else the page's `autofocus` button, else the first one.
  function buttonToRestore(): HTMLElement | null {
    const buttons = visibleActionButtons();
    if (lastAction && buttons.includes(lastAction)) return lastAction;
    return (
      buttons.find((el) => el.hasAttribute("data-autofocus")) ??
      buttons[0] ??
      null
    );
  }

  // Arrow keys move the focus (and so the filled look) between action buttons.
  // If nothing has focus (the visitor clicked blank space, or tabbed away), any
  // arrow key first brings back the action that was focused before, so the keys
  // keep working without having to hover a button. If focus is on some other
  // control (a link, the settings button), the key keeps its normal job of
  // scrolling the page; so it does when the restored button is out of view,
  // except on the Projects page, where the button is scrolled into view instead
  // (see the focus call below). On a case study they're
  // also left alone past the Overview, where the page is for reading and a
  // focused button is just a leftover.
  document.addEventListener("keydown", (event) => {
    const step = ARROW_STEP[event.key];
    if (!step) return;
    if (event.defaultPrevented) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
      return;
    if (isTypingTarget(event.target) || modalIsOpen()) return;
    if (!actionFocusIsLive()) return;

    const current = (
      document.activeElement as HTMLElement | null
    )?.closest<HTMLElement>(".action-button");
    if (!current) {
      if (!nothingFocused()) return;
      const target = buttonToRestore();
      // Elsewhere an arrow key keeps scrolling the page when the button can't be
      // seen. On the Projects page the actions are the page's main controls and
      // its bottom bar sits below the content, so in a short window it can be
      // off-screen: bring the focus back anyway (without scrolling to it).
      if (!target) return;
      const visible = isInView(target);
      if (!visible && document.body.dataset.page !== "home") return;
      // Just restore the focus; the next press moves along the list. When the
      // button is off-screen (Projects page only) let the browser scroll it into
      // view: a focused button that can't be seen is worse than a page jump.
      event.preventDefault();
      target.focus({ preventScroll: visible });
      return;
    }
    const buttons = visibleActionButtons();
    const index = buttons.indexOf(current);
    if (index < 0) return;

    // Stop at the ends rather than wrapping, but still swallow the key so the
    // page doesn't scroll while you're in the list.
    event.preventDefault();
    buttons[Math.min(Math.max(index + step, 0), buttons.length - 1)].focus();
  });

  // Moving the mouse over a button focuses it, so the filled look follows the
  // mouse and only one button is ever filled. (Mouse only: touch has no hover.)
  // This listens for actual movement rather than "pointer entered": Tab and
  // scrolling shift buttons under a mouse that is sitting still, and the
  // browser reports that as an enter, which used to steal focus from wherever
  // the visitor had just tabbed to.
  //
  // "Actual movement" is judged by comparing the pointer's position with its last
  // one, not by the event's movementX/movementY: those aren't reliably non-zero
  // in every browser (Safari), which would leave the buttons unable to take
  // focus from hover at all.
  let lastPointerX = Number.NaN;
  let lastPointerY = Number.NaN;
  document.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const moved =
      event.clientX !== lastPointerX || event.clientY !== lastPointerY;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    if (!moved) return;
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      ".action-button",
    );
    if (!button || button === document.activeElement) return;
    if (button.closest("[hidden]")) return;
    button.focus({ preventScroll: true });
  });

  // The filled look is the focus state, so clicking blank space (which would
  // drop focus to the page body) must not un-fill the button. Take the focus
  // straight back, unless it moved to something else or the window itself lost
  // focus (switching tabs or apps).
  document.addEventListener("focusout", (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      ".action-button",
    );
    if (!button || event.relatedTarget || !actionFocusIsLive()) return;
    if (performance.now() - lastTabAt < 300) return;
    setTimeout(() => {
      if (!document.hasFocus() || !button.isConnected) return;
      if (document.activeElement && document.activeElement !== document.body) {
        return;
      }
      button.focus({ preventScroll: true });
    }, 0);
  });

  // Runs on first load and after every client-side navigation.
  document.addEventListener("astro:page-load", () => {
    lastAction = null;
    focusDefaultAction();
  });
}
