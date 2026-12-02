# Cloudflare Pages Deployment Guide (`mulhamfetna.com`)

`portal/` is a zero-build static web application (vanilla ES modules + local vendored `three`, `3Dmol`, and `reveal.js` + precomputed benchmark JSON files in `portal/data/`).

## Steps in Cloudflare Dashboard
1. Open **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select repository **`mulhamfetna/bioengineering-computational-chemistry-camp-algorithms`**.
3. Configure build settings:
   - **Production branch:** `main`
   - **Framework preset:** `None`
   - **Build command:** *(leave blank)*
   - **Build output directory:** `portal`
4. Click **Save and Deploy**.
5. Under **Custom domains**, add your subdomain (e.g., `labs.mulhamfetna.com` or `compchem.mulhamfetna.com`)—Cloudflare automatically creates the CNAME record and SSL certificate.

## Local Preview Before Deploying
```bash
cd portal
python3 -m http.server 8080
```
Then visit:
- Portal: `http://localhost:8080/`
- Module 1 Slides: `http://localhost:8080/slides/module1-algorithms.html`
- Module 2 Slides: `http://localhost:8080/slides/module2-algorithms.html`
