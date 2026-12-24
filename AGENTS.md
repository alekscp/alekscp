# AGENTS.md - Guidelines for Agentic Coding

This document provides guidelines for AI agents working on this static website repository.

## Project Overview

This is a single-page static website consisting of:
- Static HTML files with inline CSS/JavaScript
- Homepage: `index.html`
- Offer page: `services/hermes-agent-deployment/index.html`
- Cloudflare Workers static asset deployment via `wrangler.toml`
- No frontend build process, dependencies, or frameworks
- No testing framework
- Service website for Aleks CP, focused on AI agent infrastructure consulting and self-hosted Hermes deployments
- AI-readable and discovery files: `robots.txt`, `llms.txt`, `llms-full.txt`, and `/sitemap.xml` (dynamically generated at build time by `scripts/generate-sitemap.mjs` and served by `src/worker.mjs`)

## Build/Lint/Test Commands

### Development
```bash
# Run the site through its Cloudflare Worker and static asset configuration
npx wrangler dev
# Then visit http://localhost:8787
```

This repository pins Node.js 24 in `.node-version` for fnm. From the repository root, run `fnm use` to select it, then `npx wrangler dev`. If your shell is not configured to switch automatically, run `eval "$(fnm env --use-on-cd)"` once in that shell and `fnm use` again. Wrangler serves the configured static assets and runs `src/worker.mjs`, including redirects and response headers. Visit http://localhost:8787 and stop the server with Ctrl+C.

### Validation
```bash
# HTML validation (requires html5validator or similar)
pip install html5validator
html5validator --root . --match index.html

# CSS validation (requires stylelint)
npm install -g stylelint
stylelint index.html

# JavaScript linting (requires eslint)
npm install -g eslint
eslint index.html
```

### Testing
```bash
# No automated tests - manual browser testing required
# Test on multiple browsers: Chrome, Firefox, Safari, Edge
# Test responsive breakpoints: 760px, 320px
```

### Deployment
```bash
# Deploys happen from Cloudflare Workers Git integration on pushes to website.
# GitHub Actions deployment is intentionally disabled unless re-enabled later.

# Local deploy, if Wrangler is installed and .env values are available
wrangler deploy
```

## Code Style Guidelines

### HTML
- Use semantic HTML5 elements (`<header>`, `<main>`, `<section>`, `<footer>`, `<nav>`)
- Proper nesting and closing tags
- Lowercase element names
- Quote all attributes
- Self-closing void elements: `<br />`, `<img />`, `<input />`
- Maintain accessible markup (proper ARIA when needed)
- Meta tags for SEO and social sharing in `<head>`

### CSS (Inline in `<style>`)

#### Organization
- CSS variables in `:root` for colors, spacing, sizing
- Mobile-first responsive design
- BEM-like naming: `.hero-left`, `.hero-right`, `.project-title`
- Group related styles together

#### Specific Rules
- Use CSS custom properties (`--bg`, `--fg`, `--accent`) for theming
- Use `rem` for font sizes, spacing, and padding
- Use `px` for borders and small values
- Use `rgba()` for transparency with fallback
- Flexbox and Grid for layouts
- Media queries at `max-width: 760px`
- Keep specificity low; avoid `!important`

#### Transitions
- Use consistent transition timing: `transition: all 0.2s ease;`
- Keep animations subtle and professional
- Consider accessibility with `@media (prefers-reduced-motion: reduce)`

### JavaScript (Inline in `<script>`)

#### General
- Vanilla JavaScript only (no frameworks)
- Modern ES6+ features
- Minimal DOM manipulation
- Event listeners with proper cleanup
- Use `const` and `let`, avoid `var`

#### Patterns
```javascript
// Smooth scroll for anchor links
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener('click', e => {
    const target = document.querySelector(a.getAttribute('href'));
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth" });
    }
  });
});

// Dynamic content updates
const yearEl = document.getElementById('year');
if (yearEl) {
  yearEl.textContent = new Date().getFullYear();
}
```

#### Error Handling
- Check for element existence before manipulation
- Graceful degradation for unsupported features
- Try-catch for critical operations

## Naming Conventions

### Files
- `index.html` - Single entry point
- Use lowercase with hyphens if adding files: `styles.css`, `script.js`

### HTML
- Classes: lowercase with hyphens (`.hero-left`, `.btn-secondary`)
- IDs: lowercase with hyphens (`#about`, `#contact`)
- Semantic naming over presentational

### CSS
- Variables: `--bg`, `--fg`, `--accent` (short but descriptive)
- Classes follow BEM: `.block-element--modifier`

### JavaScript
- Variables: camelCase (`currentYear`, `targetElement`)
- Functions: camelCase with verb prefix (`scrollToSection`, `updateYear`)
- Constants: UPPER_CASE (if used)

## Design Guidelines

Light "paper and ink" system, loosely inspired by technical/blueprint editorial design. All pages share the same tokens.

### Typography
- Inter (400/500/600) for text, IBM Plex Mono (400/500) for labels, metadata, numbers, and code (one Google Fonts request)
- Headings: weight 500, tight tracking (`-0.03em` to `-0.065em`), `text-wrap: balance`
- Labels: mono, ~0.72rem, uppercase, `letter-spacing: 0.1em`
- Responsive font sizes with `clamp()`; body line-height 1.65-1.7; text measure ~56-68ch

### Colors
- Paper `#f6f5f0`, ink `#252821`, muted `#5c6055`, subtle `#6c7065`
- Hairlines `#d7d9cf` / `#bfc3b6`; one accent: sage `#4c5f3f` (soft `#e6ece1`)
- No gradients, glass, or shadows; keep text at WCAG AA (4.5:1) or better

### Layout
- Single column, 44rem (home) to 58rem (long-form) max width
- Top strip and footer separated by a 1px ink rule; sections by 1px hairlines; dotted rules inside lists and cards
- Metadata as a `<dl>` row (label above value), like a spec sheet

### Components
- Cards: card background, 1px hairline border, 3px radius, no hover lift
- Index rows: number, title, mono meta, arrow (homepage)
- Buttons: mono uppercase; primary filled sage, secondary 1px ink border
- Code blocks: dark `#1f221c`, `overflow-x: auto`, `tabindex="0"`

## Responsive Design

- Desktop: Full grid layout
- Mobile (<760px): Single column, stacked
- Touch-friendly spacing and targets
- Readable text at all sizes

## Accessibility

- Semantic HTML structure
- Proper heading hierarchy
- Sufficient color contrast (4.5:1 minimum)
- Keyboard navigation support
- ARIA attributes where needed
- Alt text for images (if added)

## Performance

- Minimal external dependencies
- Optimize images (if added)
- Minify HTML/CSS/JS for production
- Use efficient selectors
- Avoid heavy animations

## Git Workflow

```bash
# Check status
git status

# Stage changes, including AI-readable files and pages when updated (sitemap.xml is generated dynamically on build)
git add index.html services/hermes-agent-deployment/index.html robots.txt llms.txt llms-full.txt

# Commit with descriptive message
git commit -m "update: refine AI services homepage"

# Push to remote website for deployment
git push origin website
```

## Special Notes for AI Agents

- Public name should be `Aleks CP`
- This is a service site for AI agent infrastructure, Hermes deployments, DevOps automation, and cloud/backend reliability
- Maintain professional, clean, and modern aesthetic
- No backend, database, or complex dependencies
- Focus on simplicity, performance, and accessibility
- Single-file architecture means changes affect entire page
- Keep visible frontend copy concise; put fuller crawler-facing context in `llms-full.txt`
- Test across multiple browsers before finalizing

## Tools Recommendations

- **Editor**: VS Code, Sublime Text, or Neovim
- **Browser DevTools**: Chrome/Safari/Firefox
- **Validation**: W3C Validator, stylelint, eslint
- **Performance**: Lighthouse, WebPageTest
- **Accessibility**: axe DevTools, WAVE
- **Deployment**: Netlify, Vercel, or direct file upload

## Common Tasks

### Update Content
1. Edit text directly in HTML
2. Update meta description if needed
3. Test in browser
4. Commit changes

### Modify Styles
1. Update CSS in `<style>` block
2. Check responsive breakpoints
3. Test hover states
4. Verify accessibility

### Add New Section
1. Add `<section>` with semantic ID
2. Update navigation links
3. Apply consistent card styling
4. Ensure mobile responsiveness

## Contact

For questions about this project: me@alekscp.com
