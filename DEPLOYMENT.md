# Free Deployment Guide

This project has three parts:

- `backend`: Express API and MongoDB connection
- `frontend`: React web app
- `mobile`: Expo/React Native app

For a free public deployment that works on phones, tablets, and computers, deploy the web app and API, then open the web URL from any device.

## Recommended Free Setup

- Database: MongoDB Atlas free cluster
- Backend API: Render free Web Service
- Frontend web app: Vercel free project, or Render free Static Site

Notes:

- Render free web services can sleep after idle time, so the first request may take about a minute.
- Uploaded files saved in `backend/uploads` are not permanent on free Render because the service filesystem is temporary. For real production uploads, use object storage such as Cloudinary, S3, or similar.

## 1. Create MongoDB Atlas Database

1. Create a free MongoDB Atlas cluster.
2. Create a database user and password.
3. Allow network access from your backend host. For the simplest first deploy, allow `0.0.0.0/0`, then tighten it later if needed.
4. Copy the connection string. It should look like:

```text
mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/exam_management?retryWrites=true&w=majority
```

## 2. Deploy Backend on Render

Create a new Render Web Service from your GitHub repository.

Use these settings:

```text
Root Directory: backend
Runtime: Node
Build Command: npm install
Start Command: npm start
Instance Type: Free
```

Add these environment variables in Render:

```text
MONGODB_URI=your_mongodb_atlas_connection_string
JWT_SECRET=use_a_long_random_secret
NODE_ENV=production
CORS_ORIGIN=https://your-frontend-domain.vercel.app
CLIENT_URL=https://your-frontend-domain.vercel.app
RESEND_API_KEY=your_resend_api_key
RESET_EMAIL_FROM=Exam Portal <no-reply@your-verified-domain.com>
```

After deploy, test:

```text
https://your-backend-domain.onrender.com/api/health
```

It should return:

```json
{ "status": "ok" }
```

### PDF question extraction prerequisites

The backend runs text extraction through the Apache PDFBox helper in `backend/pdfbox-extractor`.
Build it in the backend directory before starting the API:

```powershell
cd backend
npm run build:pdf-extractor
npm start
```

The build host needs Java 17 or newer and Maven; the runtime host needs Java 17 or newer. Set
`PDFBOX_EXTRACTOR_JAR` only if the shaded `pdfbox-extractor.jar` is installed somewhere other
than `backend/pdfbox-extractor/target/pdfbox-extractor.jar`. OCR is optional and requires
Tesseract OCR on the backend host's `PATH` (or set `TESSERACT_BIN`). OCR is limited to 50 pages;
text extraction is limited to 250 pages. PDF jobs run asynchronously, are private to administrators,
and stay inactive and pending review until an administrator confirms the import.

The Node-only Render setup above does not install Java or Tesseract by default. For PDF extraction,
use a backend image/build environment that provides Java and Maven; add Tesseract to that image only
if scanned-PDF OCR is required. Set the build command to `npm install && npm run build:pdf-extractor`;
the API processes one PDF at a time to bound memory and CPU use.

## 3. Deploy Frontend on Vercel

Create a new Vercel project from the same GitHub repository.

Use these settings:

```text
Root Directory: frontend
Framework Preset: Create React App
Build Command: npm run build
Output Directory: build
```

Add this environment variable in Vercel:

```text
REACT_APP_API_URL=https://your-backend-domain.onrender.com/api
```

Deploy, then copy the Vercel frontend URL.

Go back to Render and update:

```text
CORS_ORIGIN=https://your-frontend-domain.vercel.app
CLIENT_URL=https://your-frontend-domain.vercel.app
```

Redeploy the backend after changing these values.

## 4. Deploy Frontend on Render Instead

If you prefer using only Render, create a Render Static Site.

Use these settings:

```text
Root Directory: frontend
Build Command: npm install && npm run build
Publish Directory: build
```

Add this environment variable:

```text
REACT_APP_API_URL=https://your-backend-domain.onrender.com/api
```

Then update the backend `CORS_ORIGIN` and `CLIENT_URL` to the Render static site URL.

## 5. Run Mobile App Against Deployed API

For Expo, start the mobile app with the deployed API URL:

```powershell
cd mobile
$env:EXPO_PUBLIC_API_BASE_URL="https://your-backend-domain.onrender.com/api"
npm start
```

Then scan the QR code with Expo Go.

## Required URL Pattern

Use these exact shapes:

```text
Frontend REACT_APP_API_URL=https://your-backend-domain.onrender.com/api
Backend CORS_ORIGIN=https://your-frontend-domain.vercel.app
Backend CLIENT_URL=https://your-frontend-domain.vercel.app
Mobile EXPO_PUBLIC_API_BASE_URL=https://your-backend-domain.onrender.com/api
```

Do not use `localhost` after deployment. `localhost` only works on your own computer.
