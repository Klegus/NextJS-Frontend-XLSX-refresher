import DOMPurify from 'dompurify';

let hooked = false;

// The same HTML is sanitised on every render of the plan - keep the last results
const cache = new Map<string, string>();

// DOMPurify makes its own Trusted Types policy when the browser has the API. While a page
// is printed Chrome pauses it and refuses to run such policy callbacks ("The provided
// callback is no longer runnable"), so the re-render for paper crashed the whole app.
// The site does not enforce Trusted Types; a plain object keeps the sanitising the same
// and never goes through a browser callback.
const PLAIN_POLICY = { createHTML: (html: string) => html, createScriptURL: (url: string) => url };

// HTML from the backend (plan tables, Moodle announcements) is sanitised before
// it is inserted with dangerouslySetInnerHTML: the backend already escapes cell
// text, this is the second layer (scripts, event handlers, javascript: URLs).
export function sanitizeHtml(html: string | null | undefined): string {
  if (!html) return '';
  // Server render: the data is fetched in the browser, nothing to show yet
  if (typeof window === 'undefined') return '';
  if (!hooked) {
    DOMPurify.addHook('afterSanitizeAttributes', node => {
      if (node.tagName === 'A' && node.getAttribute('target') === '_blank') {
        node.setAttribute('rel', 'noopener noreferrer');
      }
    });
    hooked = true;
  }
  const known = cache.get(html);
  if (known !== undefined) return known;
  const clean = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true }, ADD_ATTR: ['target'],
    TRUSTED_TYPES_POLICY: PLAIN_POLICY as unknown as TrustedTypePolicy,
  });
  if (cache.size >= 12) cache.delete(cache.keys().next().value as string);
  cache.set(html, clean);
  return clean;
}
