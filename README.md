# Little Moments — birthday surprise

A mobile-friendly React birthday experience with a Node.js API and SQLite storage. Surprise pages have unique share links, photos are stored on the server, and an owner-only page shows anonymous view counts.

## Requirements

- Node.js 22.13 or newer (the server uses the built-in `node:sqlite` module)
- npm

## Run locally

Open two terminals in this project folder:

```powershell
npm run api
```

```powershell
npm run dev
```

Open the Vite URL shown in the second terminal (usually `http://localhost:5173`). The SQLite database and uploaded photos are created in `data/`.

## Share on your local Wi-Fi

Start Vite with `npm run dev`, then use your computer's local IPv4 address and Vite port (for example `http://192.168.1.10:5173`). Both phones must be on the same Wi-Fi and the computer firewall must allow the connection. A local address only works on that network; use the production setup below for a link that works anywhere.

## Deploy one public link

Deploy this project as a **Node Web Service** on a host that supports persistent disks (for example Render):

1. Connect the Git repository and set its **Root Directory** to `ai-resume-frontend` if the app is in a subfolder.
2. Set the build command to `npm install && npm run build` and the start command to `npm start`.
3. Use Node.js 22.13+.
4. Attach a persistent disk mounted at `/var/data`.
5. Add environment variables:
   - `DB_PATH=/var/data/birthday.sqlite`
   - `UPLOAD_DIR=/var/data/uploads`
   - `NODE_VERSION=24`
6. Deploy. The web service serves the React app, API, and uploaded photos from the same HTTPS origin. Copy the `?id=...` link from the owner page and send it to any phone.

Do not use an ephemeral filesystem for production: the SQLite database and uploaded photos must live on the persistent disk. Back up that disk to preserve created surprises and view totals.

## What is saved

- Surprise name, message, six captions, and up to six resized photos
- An anonymous timestamp for each page open; the owner page shows the total and latest open time

The app does not save visitor names, phone numbers, IP addresses, locations, or device/browser details. Owners can edit a surprise from the browser that created it; the private owner token is stored in that browser's local storage. Keep that browser data and the server's persistent disk safe.

## API

- `POST /api/surprises` — create a surprise; returns its public ID and one-time owner token
- `GET /api/surprises/:id` — read a public surprise
- `POST /api/surprises/:id/views` — record an anonymous view timestamp
- `GET /api/admin/:id` — read settings and view totals (requires owner token)
- `PUT /api/admin/:id` — update settings/photos (requires owner token)
- `GET /api/health` — health check
