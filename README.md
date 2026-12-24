# Vator Master

category: commercial

Run the elevators of a growing tower. Riders rate every trip on a phone app, and the ratings pay for better cabs.

## Local Development

```powershell
npm ci
npm test
npm run dev
```

## Static Build

```powershell
npm run build
npm run preview
```

The built static site is written to `dist/`.

## Docker

```powershell
docker compose up
```

Open `http://localhost:8080` in your browser. This runs the published image, or builds one from this folder if it can't pull it. Other commands:

- `docker compose up --build` builds and runs your local changes.
- `docker compose pull` gets the newest published image.
- `$env:IMAGE_TAG = 'v1.0.0'; docker compose up` runs a chosen version. Every image tag is listed on the repository's package page.

While the package is private, run `docker login ghcr.io` first, with a classic token that has the `read:packages` scope.

## Publishing

Two workflows in `.github/workflows/` run the tests and then publish each push to `main`. Both are off until a person adds a repository variable, under Settings, Secrets and variables, Actions, Variables:

- **`ENABLE_PAGES` = `true`:** publishes the site to GitHub Pages. First set Settings, Pages, Source to "GitHub Actions". On a free organization plan, Pages needs a public repository.
- **`ENABLE_IMAGE` = `true`:** publishes the image `ghcr.io/gamezonejr/vator-master`. Git tags such as `v1.0.0` also publish an image with that tag.

Delete the variable to stop publishing. What's already published stays up. To undo a bad release, revert the merge on `main`, or set `IMAGE_TAG` to an earlier image tag.
