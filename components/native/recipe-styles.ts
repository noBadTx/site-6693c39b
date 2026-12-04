// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>;
// the platform ships no stylesheet of its own, so the site's look is this
// recipe and the styles its engineer writes. Rules that fetch, execute or
// cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#DAEC83;--surface:#FFFFFF;--text:#192419;--accent:#30542D;--secondary:#EFF2E8}*{box-sizing:border-box}body{margin:0;color:var(--text);background:var(--surface);font:18px/1.55 'Public Sans',Arial,sans-serif}.wrap{max-width:1200px;margin:auto;padding-inline:clamp(16px,4vw,32px)}h1,h2,h3{font-family:Manrope,Arial,sans-serif;text-wrap:balance;line-height:1.08}p,li{text-wrap:pretty;max-width:72ch}button{min-height:48px;padding:8px 20px;border-radius:6px}a{color:inherit} :focus-visible{outline:3px solid #30542D;outline-offset:3px}";
