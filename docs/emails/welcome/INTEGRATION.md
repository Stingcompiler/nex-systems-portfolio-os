# Welcome email — integration notes

Files:
- `email-template.html`: the HTML body, with placeholders.
- `email-plain.txt`: the plain-text alternative. Send it as the `text/plain` part of a `multipart/alternative` message.
- `email-preview.html`: the same template rendered with sample values.

## Placeholders

| Placeholder | Where it appears | Content | How to handle it |
|---|---|---|---|
| `{{preview_text}}` | Hidden preheader shown in the inbox list | Plain text, about 40–90 characters | HTML-escape it |
| `{{brand_name}}` | `<title>`, header, sign-off ("The … team"), footer | Plain text | HTML-escape it (`& < > " '`) |
| `{{brand_initial}}` | Georgia letter in the sign-off strip | One character | HTML-escape it |
| `{{first_name}}` | "Hi …," | Plain text | HTML-escape it. If it is empty, fall back to something like "there", so the line doesn't read "Hi ," |
| `{{website_url}}` | Header brand link and the footer "Visit website" link | Absolute `https://` URL | Validate it (see below), then attribute-escape it |
| `{{dashboard_url}}` | Primary button | Absolute `https://` URL | Validate it (see below), then attribute-escape it |
| `{{support_email}}` | "Talk to our team" and "Get in touch" (`mailto:`), plus the plain-text version | Email address | Validate it as an email address, percent-encode it for `mailto:`, then attribute-escape it |

In the plain-text version, substitute the same values without HTML escaping.

## Safety rules for the integration layer

- **Escape every value.** Never put raw user data into the HTML.
- **Validate URLs before substituting them.**
  - Accept only `https:` (or `http:` if you have to) with a host on an allow-list, such as your own domain.
  - Reject `javascript:`, `data:`, `vbscript:` and relative URLs.
  - If a URL fails, don't send the email. Never fall back to a guessed link.
- **Validate the email address.** It must be a single address with no spaces, commas or line breaks, so it can't inject headers.
- **The template contains no tracking, verification or unsubscribe links.**
  - If this is a transactional email (account created), most providers allow it without an unsubscribe link.
  - If your provider or legal context requires one, add it to the footer next to "Get in touch".
- **Substitute values into the HTML before sending, with no CSS inlining step.** The styles are already inline, and the `<style>` block only holds resets and the mobile media query. Some ESPs re-inline CSS. If yours does, keep the `@media` block un-inlined, which is the default in Premailer, Juice and most ESPs.

## Implementation notes

- **Layout:**
  - Tables throughout, every one with `role="presentation"`.
  - No flexbox, grid, JavaScript, forms, web fonts or external CSS.
  - Fonts are Arial or Helvetica, and Georgia for the initial.
- **Width:**
  - The 600px maximum comes from `max-width` combined with `width="600"`.
  - Outlook for Windows gets a conditional fixed-width table (`<!--[if mso]>`).
- **Button:**
  - It is a table cell with a background colour. The `<a>` inside it carries the padding, so the whole button is clickable in Apple Mail, Gmail and iOS.
  - Outlook for Windows ignores padding on `<a>`, so the cell supplies it through `mso-padding-alt`. There, only the text is clickable, but the button looks the same.
- **Mobile (below 620px):**
  - Changes come from a single `@media` block: 12px outer padding, 26px side padding, a 48/49 headline, and 46/42 hero padding. The header label drops under the brand.
  - Clients that strip `<style>`, such as some Gmail app and IMAP combinations, show the desktop layout scaled down. It stays readable, with no horizontal scrolling inside 600px.
- **Dark mode:**
  - The template declares `color-scheme: light`, so it opts out of dark mode.
  - Some clients force-invert anyway, Outlook.com and the Gmail apps among them. The palette has no images, and the text and backgrounds are high contrast, so inverted output stays legible.

## What was tested

- **Rendering:** Chromium, through the app's browser pane, opening `email-preview.html` directly.
  - At 1280px: the container is 600px, the headline 62/62, hero padding 56/48 with 44px sides, outer padding 48/20.
  - The button link fills the full button area (54px link inside a 54px cell).
  - All five links resolve to the expected `https:` and `mailto:` targets.
  - There is no horizontal scroll.
- **Mobile:** 375px wide.
  - The container is 351px, the headline 48/49, hero padding 46/42 with 26px sides, outer padding 12px.
  - The header wraps, and there is no horizontal scroll.
- **Contrast,** computed against WCAG 2.x:

  | Text | Ratio |
  |---|---|
  | Body / headline | 15.1:1 |
  | Secondary text | 5.4:1 |
  | Button | 11.9:1 |
  | Sign-off | 12.7:1 |
  | Brand initial (large text) | 3.8:1 |

- **Not tested:** real Gmail, Apple Mail or Outlook clients. No email-testing service such as Litmus or Email on Acid was available. Run a test send, or a Litmus or Email on Acid pass, before production. Outlook for Windows (the Word renderer) matters most.

## Known limitations

- **Two of the colours you specified fall slightly below WCAG AA (4.5:1) for small text.** I kept them as specified.
  - The step numbers (#747B6B, 12px) measure 4.2:1.
  - The footer text (#6B7066 on #EAE9E5, 11px) measures 4.2:1.
  - To pass, darken both to about #62685C.
- **The −3.5px headline letter-spacing is ignored by some Outlook versions,** which use normal spacing. That is a cosmetic difference only.
- **Outlook for Windows ignores `text-transform: uppercase`,** so the labels are already written in capitals in the source.
