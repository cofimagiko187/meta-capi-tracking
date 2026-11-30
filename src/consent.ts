// Consent state. Storing the visitor's own choice is the only write allowed before consent.
export const CONSENT_KEY = "tracking-consent";
export const consentEvents = new EventTarget(); // fires "change" when the choice is saved

export type ConsentChoice = "yes" | "no";

function storage(): Storage | undefined {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage;
  } catch {
    return undefined;
  }
}

export function hasConsent() {
  try {
    return storage()?.getItem(CONSENT_KEY) === "yes";
  } catch {
    return false;
  }
}

export function setConsent(choice: ConsentChoice) {
  try {
    storage()?.setItem(CONSENT_KEY, choice);
  } catch {}
  consentEvents.dispatchEvent(new Event("change"));
}

/** Run `fn` now if consent exists, otherwise once consent is given. Returns an unsubscribe function. */
export function onConsent(fn: () => void) {
  if (hasConsent()) {
    fn();
    return () => {};
  }
  const handler = () => {
    if (hasConsent()) {
      consentEvents.removeEventListener("change", handler);
      fn();
    }
  };
  consentEvents.addEventListener("change", handler);
  return () => consentEvents.removeEventListener("change", handler);
}
