# Sticker Sheet Maker

Make a printable sticker sheet with cut lines, right in your web browser.
Nothing is uploaded anywhere: your artwork stays on your own computer.

**The steps:** choose a page size → add your artwork → arrange it → add cut lines → download a PDF (or files for Cricut / Silhouette).

**Your work is saved automatically** in this browser: close the tab and it is back next time. To keep a sheet for later or move it to another computer, click **Save project** (top left). It downloads one `.stickersheet` file with your artwork inside; **Open…** brings it back, and **New** starts an empty sheet.

---

## Starting the app

You only need to do the setup once.

1. Install **Node.js** (version 20 or newer) from <https://nodejs.org>. Pick the "LTS" download and click through the installer.
2. Open a terminal in this folder. On Windows: open the folder in File Explorer, click the address bar, type `powershell` and press Enter.
3. Type this and press Enter (it downloads the app's building blocks, about a minute):

   ```
   npm install
   ```

4. Start the app:

   ```
   npm run dev
   ```

5. Open the address it shows (usually <http://localhost:5173>) in Chrome, Edge or Firefox.

To stop the app, go back to the terminal and press `Ctrl + C`. Next time, just do steps 2, 4 and 5.

It works best on a laptop or desktop screen.

---

## Using it

### 1. Choose your paper

At the top, pick a **Page size**. A4 is chosen to start with. There are A0–A6, B4, B5, SRA3, US Letter, Legal, Tabloid, photo sizes (4×6, 5×7 in) and large-format sizes (12×18, 13×19 in).

- Click **Portrait / Landscape** to turn the page.
- Pick **Custom…** to type your own size in mm, cm or inches, then press Enter.
- You can change the page size at any time. Your stickers stay where they are; any that no longer fit are marked **Off the page**.

### 2. Add your artwork

Drag your files onto **"Drop files here"** on the left, or click it to choose them. You can add several at once.

- **PNG** – best with a transparent background, so the cut line can follow the shape.
- **JPG** – photos. Phone photos that were taken sideways are turned upright. Use **Remove background** to give them a shaped cut line.
- **SVG** – vector artwork; it stays perfectly sharp at any size.
- **PDF** – if the PDF has several pages, you choose which pages to use.

**Add text…** (under the upload area) makes a sticker from words: type them (Enter for a new line), pick a font, bold or italic, a colour, and an outline. A thick outline makes sturdier stickers. Select a text sticker and click **Edit text…** to change it later.

**Remove a picture** from the list by pointing at it and clicking the **✕** in its corner. If stickers on the page use it, the app asks first and takes them off too; **Undo** brings them back.

If a file can't be used, a message explains why. For safety, anything inside an SVG that could run code or load things from the internet is removed.

### 3. Arrange your stickers

- **Click** a picture on the left to put it on the page, or **drag** it to where you want it. You can use the same picture as many times as you like.
- **Move** a sticker by dragging it. **Resize** it with the corner handles, or type an exact **Width** / **Height** on the right.
  Proportions are kept unless you untick **Keep proportions**.
- **Shift+click** to pick several stickers; **Ctrl+A** picks all.
- **Duplicate**, **Delete**, **Bring forward** and **Send backward** are on the right.
- **Turn** a sticker with the round handle above it (it clicks into place every 45°), the **↺ 90° / ↻ 90°** buttons, or by typing an angle in **Turn**.
- **Fill page with copies** (one sticker selected) fills the free space on the page with as many copies as fit, centred, keeping the page margin and the gap between cut lines. One **Undo** removes them all.
- **Line up** (several stickers selected): line up their left edges, centres, right edges, tops, middles or bottoms. **Space evenly across / down** makes the gaps equal in each row (or column) of 3 or more selected stickers, keeping the outer ones in place. A row is left as it is if spacing it would make stickers overlap; the app tells you when that happens.
- **Sheets:** the tabs above the page let you make several sheets with the same paper and settings. **+ Sheet** adds an empty one, **Copy** copies the one you're on, **Delete** removes it.
- **Undo / Redo** are at the top (or `Ctrl+Z` / `Ctrl+Shift+Z`).
- **Grid:** show or hide it, set its spacing, and turn on **Snap to grid** so stickers jump neatly onto grid lines.
- **Arrow keys** move the selected sticker one grid step. **Shift + arrow** moves it 0.5 mm.
- **Rulers** along the top and left show millimetres from the page's top-left corner. The numbers space out or close up as you zoom, and the selected sticker's size is shaded in blue on both rulers.
- **Zoom** with the mouse wheel or the − / + buttons; drag an empty area to move around the page.

Stickers may overlap: the app never stops you or moves things on its own.

**Remove background (PNG and JPG pictures):** select a sticker and click **Remove background…**. The app finds the background colour around the edge of the picture and shows a before/after preview.

- Click the picture to choose a different colour to remove.
- **Strength** – raise it to also remove colours that are only roughly like the background; lower it if parts of your design disappear.
- **Only the outside background** – keeps matching colours inside your design (such as white eyes or letters).
- **Smooth edges** – avoids a jagged or white fringe around your design.

Your original picture stays in the library, and **Undo** switches back. This works best on pictures with a plain background, such as logos and drawings; it can't cut a person out of a busy photo.

If a PNG or JPG would print below **300 DPI** at its size, you'll see a **Low resolution** warning. It may look blurry when printed; make it smaller or use a bigger image.

### 4. Leave room for printing and cutting

Under **Print spacing** on the right:

- **Page margin** (5 mm to start) – the blue dashed line. Many printers can't print right to the edge.
- **Gap between stickers** (3 mm to start) – the smallest space between cut lines.

Stickers that break these rules get an orange outline and a note. These are only warnings; you can still print.

### 5. Add cut lines

The cut line is the pink line your cutting machine (Cricut, Silhouette, Roland, …) follows.

1. Choose **Apply to**: the selected sticker(s) or all stickers.
2. Choose a **Shape**:
   - **Follow the artwork** – traces around your picture. **Cut line distance** sets how far outside the art it sits (2 mm to start). **Smoothness** rounds off small wiggles. Holes inside the art are ignored, and separate pieces join into one outline once they get close enough to touch. **Fill in gaps** bridges narrow notches and gaps in the line, for example between a logo and the text under it, so you don't get a thin, pinched cut there; the border stays at the normal distance everywhere else. Try 3–6 mm. **Round corners** turns sharp dips and points in the line into smooth curves, which cut cleaner and peel easier; a bigger **Corner size** gives rounder dips.
   - **Simple shape** – circle, oval, square, rectangle or rounded rectangle, with **Padding** and **Corner radius**.
3. Optional: tick **Background fill** to fill the space between your art and the cut line with a colour. Click one of the colour dots, use the rainbow dot to pick any colour, or type a colour code such as `#ff8800`. Each sticker can have its own colour: select it, choose **Selected sticker**, then pick the colour.
4. Optional: **Bleed** prints colour a little past the cut line (1 mm is plenty), so a cut that is slightly off doesn't leave a thin white edge. With a background fill the fill colour reaches further; without one, the colours at the edge of your artwork are stretched outward.
5. Click **Add cut lines**.

If a picture has no transparent background (for example a photo), its edge can't be traced. You'll get a rounded rectangle instead, and a note explaining why.

Cut lines move, resize, turn and duplicate together with their sticker.

**Sheet cut:** tick **Cut around the whole sheet** (right side, under Print spacing) for a cut line with rounded corners around the sheet, like shop-bought sticker sheets. Set your cutter to cut the stickers lightly (kiss cut) and this line all the way through. Choose how far it is from the paper edge and how round the corners are. Stickers that come closer to it than the gap get a warning.

### 6. Layers

The **Layers** box on the right lets you hide or show **Stickers** and **Cut Lines** on screen. Cut lines always sit on top.

**Cutting marks:** tick **Add cutting marks** (in the Layers box) to print marks that show where to cut with a knife or guillotine. Between stickers that are close together, a cross sits in the middle of the gap; corners with nothing nearby get marks pointing outwards; and short ticks at the page edges line up with the sticker edges (untick **Also at the page edges** to leave those out). Choose their colour and **Mark length**. The marks are never printed on a sticker. They get their own **Cutting Marks** layer: in the PDF you can switch it off in Acrobat, and for Cricut / Silhouette they're printed on the picture.

### 7. Download

Click **Export PDF** and choose the kind of file.

**PDF** – for print shops and professional cutters (Roland, Mimaki, Summa, Graphtec). Choose which layers to include (it starts with whatever is visible on screen) and, if you have several sheets, whether you want all of them (one page each) or just the one you are looking at. Click **Download PDF**.

What you get:

- The page is exactly the size you chose. **Print at "Actual size" / 100%**, not "Fit to page".
- SVG and PDF artwork stays sharp (vector); PNGs are included at full resolution.
- Cut lines are thin 0.25 pt lines in a special colour called **CutContour**, which most cutting software recognises. They show as magenta on screen.
- **Stickers** and **Cut Lines** are separate layers in the PDF, so you can switch either one off in Adobe Acrobat (Layers panel).
- Tick **Each layer on its own page** to get one PDF where every layer has its own page: for each sheet, a page with the stickers, then the cutting marks, then the cut lines. All pages are the full paper size, so they line up exactly. Handy when the printer and the cutter need separate files or pages.
- The grid, margin guides and warnings are never included in the PDF.

**Cricut or Silhouette** – these machines' apps don't read the CutContour colour, so you get two files the size of the page instead: a **print picture** (PNG, 300 DPI, see-through background) and the **cut lines** (SVG). They are made for the sheet you are looking at.

1. Upload both files to Cricut Design Space or Silhouette Studio.
2. Put the cut lines exactly over the picture (same size, same position) and attach or group them.
3. Cricut: set the picture to "Print then Cut". Silhouette: add registration marks, print, then cut.

Cricut's Print then Cut can only print an area up to 6.75 × 9.25 in (171 × 235 mm); the app warns you when your stickers cover more than that.

---

## Putting it online (GitHub Pages, free)

The app runs entirely in the visitor's browser, so GitHub can host it for free. Visitors' artwork still never leaves their computer.

1. Create a **public** repository on GitHub (for example `sticker-sheet`) and upload this folder to it, on the `main` branch.
   Leave out `node_modules`, `dist` and `test-results`. The `.gitignore` file already does this if you use Git.
2. In the repository, go to **Settings → Pages**. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Open the **Actions** tab. The "Deploy to GitHub Pages" job builds and publishes the app (about 2 minutes).
   It runs again by itself every time you push changes to `main`.
4. Your app is live at `https://<your-username>.github.io/<repository-name>/`.
   The link is also shown in **Settings → Pages**.

Hosting on a private repository needs a paid GitHub plan.

---

## For developers

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app at http://localhost:5173 |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Type check + production build into `dist/`. Set `BASE_PATH=/repo-name/` to build for a sub-folder (the Pages workflow in `.github/workflows/deploy.yml` does this for you) |
| `npm test` | Unit tests (Vitest): unit conversion, snapping, gap detection, contour offset, colours, background removal, project files, JPG orientation, Cricut files, layout, rotation, bleed |
| `npm run test:e2e` | Browser tests (Playwright). Uses the installed Microsoft Edge by default; set `PW_CHANNEL=chromium` after `npx playwright install chromium` to use Playwright's own browser |
| `npm run fixtures` | Regenerate the test artwork in `tests/fixtures/` |
| `npm run inspect-pdf -- file.pdf --page 210x297 --width 50 --png 1 --vector 2` | Check an exported PDF: page size, artwork width, layers, CutContour spot colour, vector art not rasterised |

All geometry is stored in millimetres (`src/state/types.ts`) and only converted for screen display and for PDF points (mm × 72 / 25.4, `src/lib/units.ts`).
Main parts: `src/lib/contour.ts` (cut line tracing), `src/lib/geometry.ts` (snapping, spacing checks, rotation), `src/lib/exportPdf.ts` (PDF writer with optional content groups and the Separation colour, one page per sheet), `src/lib/exportCricut.ts` (print PNG + cut SVG), `src/lib/project.ts` / `src/lib/storage.ts` (project files and the browser autosave in IndexedDB), `src/lib/bgremove.ts`, `src/lib/bleed.ts`, `src/lib/layout.ts`, `src/lib/textArt.ts`, `scripts/inspect-pdf.mjs` (PDF checker).
