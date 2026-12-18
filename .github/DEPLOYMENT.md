# Deployment

The site deploys to GitHub Pages through GitHub Actions. Every push to `main`
rebuilds the Eleventy site and republishes `_site/` - there is no manual or
branch-source deploy.

## Workflow (`.github/workflows/pages.yml`)

1. Triggers: push to `main`, or manual `workflow_dispatch`.
2. Checks out the repo and ensures GitHub Pages is enabled with source
   "GitHub Actions" (`actions/configure-pages@v6`, `enablement: true`).
3. Sets up Node 22 with npm cache, then `npm ci` and `npm run build` -
   Eleventy builds into `_site/`, and the `eleventy.before` hook generates
   the OG cards, featured covers, homepage banner and icons.
4. Adds `_site/.nojekyll`, uploads `_site/` as the Pages artifact
   (`actions/upload-pages-artifact@v5`).
5. Deploys the artifact (`actions/deploy-pages@v5`) to the `github-pages`
   environment.

The `pages` concurrency group with `cancel-in-progress: false` keeps deploys
queued in order instead of cancelling a running one.

## Custom domain

- `src/CNAME` contains `sahebansari.com` and is copied into the build output,
  which configures the custom domain on the Pages site.
- DNS must point the domain at GitHub Pages (apex A records / `www` CNAME),
  configured at the domain provider. GitHub Pages issues HTTPS automatically
  once DNS resolves.
- Repository: `sahebansari/sahebansari.github.io`.

## Verifying a deploy

- GitHub -> Actions -> "Deploy Eleventy site to GitHub Pages" (latest run).
- Then check https://sahebansari.com.

## Local build check

```bash
npm ci
npm run build   # outputs _site/
```
