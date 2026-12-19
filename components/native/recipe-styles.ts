// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>;
// the platform ships no stylesheet of its own, so the site's look is this
// recipe and the styles its engineer writes. Rules that fetch, execute or
// cover the page are not allowed in it.
export const recipeStyles: string = `
:root {
  --background: #f7faf7;
  --surface: #fff;
  --surface-alt: #edf6ef;
  --secondary: #e5f2e9;
  --text: #293f36;
  --text-muted: #50665b;
  --heading: #13382b;
  --line: #d5e3da;
  --control-line: #809b8d;
  --accent: #116b49;
  --accent-ink: #095037;
  --accent-soft: #e0f2e7;
  --accent-line: #91bda5;
  --on-accent: #fff;
  --radius: 16px;
  --radius-control: 10px;
  --control-shadow: 0 2px 4px rgb(18 65 44 / 5%);
  --panel-shadow: 0 5px 18px rgb(18 65 44 / 6%);
  --body-font: 'Public Sans', Arial, sans-serif;
  --heading-font: Manrope, Arial, sans-serif;
  accent-color: var(--accent);
}
*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; color: var(--text); background: var(--surface); font: 16px/1.65 var(--body-font); }
.wrap { max-width: 1200px; margin: auto; padding-inline: clamp(16px,4vw,32px); }
h1, h2, h3 { color: var(--heading); font-family: var(--heading-font); font-weight: 700; text-wrap: balance; line-height: 1.2; letter-spacing: -.025em; }
p, li { text-wrap: pretty; max-width: 72ch; }
button { min-height: 48px; padding: 8px 20px; border-radius: var(--radius-control); }
a { color: var(--accent); text-underline-offset: .2em; }
:focus-visible { outline: 3px solid var(--accent-ink); outline-offset: 3px; }
::selection { background: #c3e9d2; color: #102e23; }
.ss-header { color: var(--heading); background: var(--surface); border-bottom: 1px solid var(--line); }
.ss-footer { background: var(--surface-alt); border-top: 1px solid var(--line); }
.ss-header .ss-brand { color: var(--accent-ink); font-family: var(--heading-font); }
.ss-footer a, .ss-header nav a { overflow-wrap: anywhere; }
.ss-footer a:hover, .ss-header nav a:hover { color: var(--accent-ink); text-decoration: underline; }
#not-found .ss-primary:hover { background: var(--accent-ink); }
`;
