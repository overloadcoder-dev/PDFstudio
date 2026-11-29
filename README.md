# PDFStudio

PDFStudio is a free browser workspace for editing, signing, and managing PDF files. It uses static hosting and keeps documents, filenames, annotations, and signatures on your device. The tools require no account or paid service.

## Features

| Area | Available |
| --- | --- |
| Editor | Open a PDF or create a blank document, add pages, navigate and zoom, inspect bookmarks, search document text, add formatted text, images, marks, shapes, and notes. Move, resize, rotate, layer, duplicate, and undo changes. |
| Signing | Draw with a pointer or touch, type a signature, or import JPG, PNG, or WebP. Add a name or date, reuse a signature during the session, and export a visibly signed PDF. |
| Page management | Merge PDFs, split into individual pages, extract ranges, rotate, crop, and resize. The organizer supports multiple source files, thumbnails, drag or button reordering, blank pages, reversal, and batch rotation, duplication, or removal. |
| Conversion | PDF to JPG, PNG, WebP, or plain text. Create PDFs from images, plain text, or basic Markdown. Multiple split or image outputs can be downloaded as a ZIP. |
| Other tools | Add page numbers, headers, footers, and watermarks. Fill, clear, and flatten supported AcroForms. Inspect and edit common metadata and inspect or remove the document-level XMP packet. |
| Advanced | Try lossless PDF optimization or choose raster compression. Compare extracted text by page position. Run local OCR on PDFs or images in English, Malay, Simplified Chinese, and Traditional Chinese. |

The homepage shows the currently available tools. Text search and OCR can export TXT. Local storage holds theme and recent-tool preferences, which can be cleared on the Privacy page.

## Development

Use Node.js 24 LTS with npm. The runtime targets current Chromium, Firefox, and Safari with support for module workers, WebAssembly, Canvas, and Blob downloads.

```sh
npm ci
npm run dev
```

```sh
npm run typecheck
npm test
npm run generate
npx playwright install chromium
npm run test:e2e
```

The browser tests run against the generated production output using a loopback-only static HTTP server. Use `npm run preview` to serve it manually. For an installed desktop browser, set `PDFSTUDIO_BROWSER` to `chrome` or `msedge`. Playwright creates test PDFs at runtime. It covers opening, annotating, signing, undo/redo, exporting and reopening, rotated and cropped placement, page tools, forms, OCR, filtering, and responsive theme behavior.

## Deploy to GitHub Pages

1. Put this project in a GitHub repository whose default branch is `main`.
2. In **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source.
3. Push to `main` to run the workflow. It installs dependencies, checks types, runs Vitest, generates the site, tests the generated site in Chromium, and then deploys the Pages artifact.

Deployments read the site origin and base path from GitHub Pages. Pull request builds infer them from the repository name. For a custom domain, configure it under **Settings → Pages** and set up DNS and HTTPS through GitHub Pages. The optional repository variables `PDFSTUDIO_SITE_URL` and `PDFSTUDIO_BASE_URL` can override the deployment values. For example, `https://pdf.example.com` uses the root path by default. See the [GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

To reproduce a project-path production build in PowerShell:

```powershell
$env:NUXT_APP_BASE_URL = '/PDFStudio/'
$env:NUXT_PUBLIC_SITE_URL = 'https://your-owner.github.io'
npm.cmd run generate
npm.cmd run test:e2e
```

Set the base path with leading and trailing slashes, and pass the same value to generation and preview. The output directory is `.output/public`. Setting the origin enables absolute canonical and Open Graph URLs, a populated sitemap, and a sitemap reference in `robots.txt`. With no configured origin, generation omits environment-specific absolute URLs. For root hosting, use `NUXT_APP_BASE_URL=/` and the actual origin. Production hosting serves static files and requires no application runtime.

The production build includes a CSP meta tag for GitHub Pages. For hosts that let you configure HTTP response headers, use the headers sent by the local production preview.

```http
Content-Security-Policy: frame-ancestors 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Cross-Origin-Opener-Policy: same-origin
```

Set the framing directive in the HTTP response. Browsers only enforce `frame-ancestors` from a response header. [CSP specification](https://www.w3.org/TR/CSP3/#directive-frame-ancestors)

## Architecture and privacy

- `app/pages/` and `app/layouts/` contain prerendered routes, page metadata, and the main layouts.
- `app/components/editor/` contains the workspace, document rendering, Fabric controls, and signature input. `app/stores/editor.ts` tracks annotation snapshots and appended page sizes for undo and redo. The editor retains the original PDF separately to rebuild the page list when needed.
- `app/components/tools/` contains common utility workflows and the page organizer. `app/services/pdf/` has PDF input, rendering, coordinate conversion, and structural operations. Changes are applied to a copy in a dedicated worker.
- `app/services/ocr/` launches a local OCR worker on demand. `scripts/stage-assets.mjs` stages the OCR worker, core, and language packages from pinned npm dependencies. The browser fetches those assets only when OCR is requested.
- `tests/` and `.github/workflows/` cover core behavior and static deployment.

PDF.js renders source pages and Fabric.js edits independent overlays in unzoomed page coordinates. Export maps the overlay back through the PDF.js viewport matrix, including page rotation and crop offsets. It draws a transparent image overlay on each edited page and writes supported URL annotations. The original text and vector content remain in the PDF during editor exports. New overlay text is visible in other readers and uses the browser's glyph rendering. It is stored as artwork.

PDF.js renders pages using a module worker without initializing the PDF scripting sandbox or enabling XFA. Original PDF actions and attachments may be present in saved copies and are handled by the PDF reader used to open those copies. Production uses a same-origin Content Security Policy with allowances for Nuxt inline bootstrapping and OCR WebAssembly. PDF rendering assets, fonts, workers, and OCR models are served from the deployment. PDFStudio does not use analytics, document uploads, or a production API. Active work lives in memory until you export it or leave the editor.

## Limitations and roadmap

- **Editor** — New annotations are editable during the session. After reopening an export, the annotations are page artwork. Original text remains selectable where it was selectable in the source. Continuous view shows annotated pages and links to the single-page editing view.
- **Visual replacement and cropping** — Original content remains recoverable. Redaction requires removing the underlying data and is planned alongside genuine existing-text editing.
- **Signatures** — Visible signatures are available. Certificate-based signatures, password encryption, decryption, and permanent redaction are planned pending suitable engines and validation.
- **Page operations** — Reassembling pages can drop document-level bookmarks, tags, and interactive form definitions. Resizing fits and centers the visible content at the chosen page size. Compression may produce no size improvement. Raster compression removes text, links, accessibility structure, and form interactivity.
- **Forms and fonts** — Standard single-value AcroForm controls are supported. XFA, editable multi-select lists, and form design are out of scope for this release. Native PDF text utilities use PDF standard fonts with limited character encoding. The editor can render glyphs available on the device. OCR recognition quality varies with the source and selected language.
- **Formats and memory** — PDF comparison uses extracted text by page position. Visual diff, full Markdown rendering, safe HTML and SVG conversion, Office conversion, searchable OCR PDFs, local draft recovery, and offline service-worker caching are planned. Very large documents depend on device memory. Rendered page and image dimensions are adapted to browser limits.

The advanced-engine candidates are PDFium and MuPDF. PDFium exposes low-level page-object editing and matrix APIs under a BSD-style license. Existing-text editing would still need a browser build, bindings, font subset and character mapping tests, and measured WebAssembly download and memory costs. [PDFium editing API](https://pdfium.googlesource.com/pdfium/+/refs/heads/main/public/fpdf_edit.h)

MuPDF has WebAssembly APIs for applying redactions. Its AGPL or commercial licensing needs a distribution decision. Any proposed redaction must be verified against text extraction, image and object recovery, embedded files, metadata, and prior incremental revisions before release. [MuPDF licensing](https://mupdf.readthedocs.io/en/1.27.1/license.html)

## Dependencies

| Packages | License |
| --- | --- |
| Nuxt, Vue, Pinia, Tailwind CSS | MIT |
| pdf-lib and Fabric.js | MIT |
| PDF.js | Apache 2.0 |
| Tesseract.js, its core, and upstream Tessdata language models | Apache 2.0 |
| @tesseract.js-data language package wrappers | MIT |
| Lucide | ISC and MIT notices in package |
| DM Sans Variable | SIL Open Font License 1.1 |
| fflate and Vitest | MIT |
| Playwright | Apache 2.0 |

The lockfile records the exact dependency graph. Static generation includes upstream license notices in `licenses/`.

## Contributing

Keep document processing local and load heavy engines only for the tool that uses them. Use fixtures that contain no private data. For changes to export, coordinate transforms, page ordering, or form structure, add or update a regression test that reopens the resulting PDF. Run type checking, unit tests, static generation, and browser tests before submitting.
