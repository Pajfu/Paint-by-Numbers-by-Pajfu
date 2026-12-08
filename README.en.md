**Polski:** [README.md](README.md)

# Paint by Numbers by Pajfu

## About

A local Paint by Numbers generator. It selects colors, creates regions and shared contours, places labels, and lets you review and edit a pattern before printing. Export checks report blocking issues separately from warnings.

The project's own code is proprietary. Making this repository or a release public does not grant permission to use, copy, modify, distribute, sublicense, or commercially exploit that code. See [LICENSE](LICENSE) for the applicable terms and exceptions. Third-party components retain their own licenses, listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and `licenses/`.

## Download and run

The **3.2.1 Final** release includes the standalone `malowanie-po-numerach.html` file and a ZIP package. Open the HTML file in Edge or Chrome; no web server is required for ordinary generation. The package also contains the optional OpenAI connector and license documents. Use `SHA256SUMS.txt` to verify downloaded files.

The core generator runs locally in the browser. Face and animal detection downloads MediaPipe libraries, WASM, and models; analysis itself runs locally. The optional AI image-preparation flow is separate and requires an OpenAI API key and a separately billed API account. A ChatGPT subscription does not include API usage.

## Basic workflow

1. Choose an image and crop it. Select a physical canvas size and orientation.
2. Select the **Standard** or **Detailed** profile and a difficulty level. The app recommends settings based on the image and selected difficulty; you can adjust them manually.
3. Generate the pattern. Review it in the editor and, when needed, recolor, merge, or split regions, protect details, or move labels.
4. Run the final checks and continue to export. Blocking issues are shown with the regions that need attention.
5. Export PNG or SVG files, prepare A4/A3 printouts, or save the editable `.pbn` project.

The **Standard** profile works with images up to 1024 px on the longer side and uses a configurable small-region threshold of 16 px. **Detailed** supports up to 2000 px and uses 13 px. Smaller source images are not enlarged. The **Custom** profile exposes working resolution and detail settings; export DPI is independent of working resolution.

Difficulty also controls a canvas- and image-aware field budget. The levels target 60%, 80%, 100%, 125%, and 150% of the nominal budget, from Very Easy through Expert. This is a maximum, not a requested field count: the app does not create extra regions just to reach it, and two levels can produce the same result when no safe simplification is available. If only the automatic field limit is exceeded, the app retains the image and reports an Expert-level override.

## Palettes and editing

The built-in **Basic Palette** contains 150 independently generated working colors in CIELAB. These screen colors are not measurements of, or a catalog from, any paint manufacturer. You can import and edit palettes, rename them, choose the default, and export a palette as JSON. Palette preferences are stored in the browser and do not automatically transfer to another browser or computer.

In the editor, zoom with the mouse wheel or the zoom controls. Select a region to choose a replacement color; adjacent regions are offered first. Undo and redo are available. **Exclude this color from the next generation** affects a later generation, not the current image; the exclusion list is saved in the project.

The app adds `pbn-export-origin` metadata to PNG, SVG, `.pbn`, palette JSON, and reports. The metadata identifies the app/version, licensor, and pattern ID. It does not change image pixels, prove authenticity, or assert rights over a source image or generated artwork; it can be removed or copied.

## Order automation

The **Advanced → Open automation** workflow processes manually prepared folders of orders. Each image keeps its own crop, settings, palette, and result. The app preserves source photos and accepted results, records checksums and reports, and can save the project and PNG/SVG outputs with the order. Reopening the same order folder shows its existing processing state. Automation does not connect to email.

Optional AI preparation offers **Source**, **AI-prepared**, or **Both** variants. Nothing is sent until the user starts generation. The approved crop is sent to OpenAI without EXIF metadata or order names. AI output is not guaranteed to preserve every detail, so review each resulting pattern. The API is billed separately from ChatGPT.

To run the local connector, install Node.js 24 and pnpm 11, then in the downloaded package or repository run:

```sh
pnpm install --prod --frozen-lockfile
```

Start `Run-AI.cmd` and enter the API key in its hidden console prompt. Alternatively, set `OPENAI_API_KEY` in the process environment and run `pnpm ai:bridge`. The connector listens on localhost. Do not put an API key in project files or commit it to the repository.

## Development

Requirements: Node.js 24 and pnpm 11.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm test:browser
pnpm test:browser:extended
pnpm test:browser:all
```

Source files are in `src/`; edit source files, not the generated HTML. `pnpm test:browser:live` requires network access and models and checks real inference. `pnpm benchmark:semantics` is an optional photo benchmark, not a routine test. The benchmark manifest records source, license, and checksums for 40 public images; image files are fetched locally on demand and are not stored in the repository. Review each image's license and attribution requirements before reuse.

Example command-line usage:

```sh
node scripts/cli.cjs input.jpg output.svg settings.json
node scripts/cli.cjs --batch jobs.json
node scripts/browser-cli.cjs input.jpg output.svg recipe.json
```

## Rights and third-party notices

The program's own code is proprietary. The rights holder for the original portion of the software is **Mikołaj Pawełek**, an individual, only to the extent of rights held by him. There is no general public license for that portion. Other people's code, models, reference-generator components, and benchmark images retain their separate licenses and attribution requirements; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), [licenses/](licenses/), and [benchmark attributions](benchmark/ATTRIBUTION.md).

The project does not claim exclusive rights to third-party material, customer photos, every generated result, or the general idea of Paint by Numbers. The repository's license documents are not legal advice or confirmation of a complete chain of rights for every historical contribution. Obtain legal review before using them as customer agreements or distributing the program commercially.

## Contact

For questions about the program, licensing, or collaboration, email [pajfot@gmail.com](mailto:pajfot@gmail.com). For public bug reports and feature requests, use [GitHub Issues](https://github.com/Pajfu/Paint-by-Numbers-by-Pajfu/issues).
