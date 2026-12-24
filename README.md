<<<<<<< HEAD
# FolioCraft — Privacy-First Student Portfolio Generator

A client-side, privacy-first **Student Portfolio Generator** built with pure **HTML, CSS, and vanilla JavaScript**. All student data and photographs remain 100% on the student's computer—no backend, no cloud database, and no external API calls.

## Key Features

- **6 Professional Templates:** Minimal Classic, Modern Sidebar, Creative Bold, Executive Slate, Academic Serif, and Tech Grid—each with its own stylesheet in `css/templates/` and customizable accent color.
- **Image Flexibility:** Choose from 8 built-in SVG avatars, upload a photo (automatically resized via Canvas and saved as a binary `Blob` in IndexedDB), or choose **No Image**.
- **Complete Student Form:** Personal info & links, Education, Skills, Projects, Experience & Internships, Certifications, **Languages**, and **Interests & Hobbies**.
- **Live Split-Pane Preview & Quick Edit:** Preview updates as you type inside `builder.html` and in the Quick Edit drawer on `preview.html`.
- **Auto-Save Status:** Debounced auto-save to IndexedDB with live status indicator (`Saving…`, `Saved Locally`, `Save Failed`).
- **Dual Local Storage:**
  - **Browser Storage (IndexedDB):** Primary database supporting multiple portfolios, photo Blobs, backup logs, and remembered folder handles. `localStorage` stores only small UI preferences.
  - **Computer Folder Storage:** Uses the **File System Access API** (Chrome/Edge/Opera desktop) with an automatic download/file-picker fallback for Firefox, Safari, and mobile browsers.
- **Backups & Safe Restoration:**
  - Export **individual** or **complete** backups as `.json` or `.zip` archives (`manifest.json`, `portfolio.json`, uploaded photo, and generated `portfolio.pdf`).
  - Restore previous `.zip` or `.json` backups with safe **Merge** (never overwrites existing data) or **Replace** modes.
  - Optional manual **Sync to Folder** toggle (default is manual Backup/Export).
  - Smart **Backup Reminders** when portfolios have never been backed up or have newer edits.
- **Safety & Privacy:**
  - Zero backend, zero Firebase/MongoDB, zero CDN requests (`jszip.min.js` and `html2pdf.bundle.min.js` are bundled locally in `js/vendor/`).
  - Strict Content Security Policy (`connect-src 'none'`).
  - Confirmation modal before deleting individual portfolios, and two-step typed `DELETE` confirmation (with one-click backup) before **Delete All My Data**.
- **Print & PDF Download:** Dedicated `@media print` rules (`css/print.css`) plus one-click offline PDF download via local `html2pdf.bundle.min.js`.

## How to Run Locally

> **Important:** Because this app uses native ES Modules (`<script type="module">`) and the File System Access API, serve the folder over `http://localhost` instead of double-clicking `index.html` directly (`file://`). Serving locally stays **100% on your computer** with zero internet needed.

### Option 1 — VS Code Live Server (Easiest)
1. Open `d:\newProject` in VS Code.
2. Install the **Live Server** extension (if not already installed).
3. Right-click `index.html` → **Open with Live Server**.

### Option 2 — Node.js (`npx serve`)
From `d:\newProject`:
```bash
npx serve .
```
Then open the printed `http://localhost:3000` URL in Chrome or Edge (recommended for full folder picker support).

### Option 3 — Python (if installed)
```bash
python -m http.server 8000
```
Then open `http://localhost:8000`.

## Running Automated Tests

Verify IndexedDB CRUD, photo Blob storage, JSON export/import, ZIP backup/restore (using local `JSZip`), File System fallback, and template rendering:

```bash
node tests/storage-tests.mjs
node tests/templates-check.mjs
```

## Browser Support Notes

| Browser | IndexedDB | PDF & Print | Folder Backup Mode |
| :--- | :--- | :--- | :--- |
| Chrome / Edge / Opera (Desktop) | Full | Full | Direct **File System Access API** |
| Firefox / Safari / Mobile | Full | Full | Automatic **Download & File-Picker Fallback** |
=======
# Foliocraft
FolioCraft is a student portfolio generator that helps students create professional portfolios using customizable templates, avatars, and profile photos. Add skills, projects, education, and achievements, then preview, edit, print, download as PDF, or export as an offline website.
>>>>>>> b4762ee709c76b088c4e7cd5cbacf5ddf6dfd29e
