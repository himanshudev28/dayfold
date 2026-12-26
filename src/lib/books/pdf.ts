/**
 * Everything that touches pdf.js. Only import this with `await import()`, so a
 * visitor who never adds a PDF never downloads it. The worker and its data are
 * served from /public/pdfjs (copied from the installed package).
 */
import type { PDFDocumentProxy } from "pdfjs-dist";
import { fingerprint, looksLikePdf, MAX_PDF_BYTES, titleFromName } from "./model";

const BASE = "/pdfjs";

export class PdfError extends Error {
  constructor(message: string, readonly reason: "not-pdf" | "too-big" | "password" | "wrong-password" | "damaged") {
    super(message);
  }
}

export const loadPdfjs = async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = `${BASE}/pdf.worker.min.mjs`;
  return pdfjs;
};

export async function openPdf(data: ArrayBuffer, password?: string): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    password,
    cMapUrl: `${BASE}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${BASE}/standard_fonts/`,
    // Plain JavaScript decoders: WebAssembly would need a looser security policy
    wasmUrl: `${BASE}/wasm/`,
    useWasm: false,
    enableXfa: false,
  });
  try {
    return await task.promise;
  } catch (error) {
    void task.destroy();
    const { name, code } = error as { name: string; code?: number };
    if (name === "PasswordException") {
      throw code === 2
        ? new PdfError("That password does not open this PDF.", "wrong-password")
        : new PdfError("This PDF is protected. Type its password to open it.", "password");
    }
    throw new PdfError("This PDF cannot be opened. It may be damaged.", "damaged");
  }
}

export interface Inspected {
  data: ArrayBuffer;
  hash: string;
  size: number;
  pages: number;
  title: string;
  author: string;
  cover?: string;
}

/** Checks a chosen file and reads what the shelf needs from it. */
export async function inspect(file: File, password?: string): Promise<Inspected> {
  if (file.size > MAX_PDF_BYTES) throw new PdfError("This file is larger than 100 MB.", "too-big");
  const data = await file.arrayBuffer();
  if (!looksLikePdf(new Uint8Array(data, 0, Math.min(1024, data.byteLength)))) {
    throw new PdfError("This is not a PDF file.", "not-pdf");
  }
  const doc = await openPdf(data, password);
  try {
    const info = ((await doc.getMetadata().catch(() => null))?.info ?? {}) as { Title?: unknown; Author?: unknown };
    const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
    return {
      data,
      hash: await fingerprint(data),
      size: file.size,
      pages: doc.numPages,
      title: text(info.Title) || titleFromName(file.name),
      author: text(info.Author),
      cover: await coverOf(doc).catch(() => undefined),
    };
  } finally {
    void doc.loadingTask.destroy();
  }
}

async function coverOf(doc: PDFDocumentProxy) {
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 300 / page.getViewport({ scale: 1 }).width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.min(900, Math.round(viewport.height));
  await page.render({ canvas, viewport }).promise;
  const url = canvas.toDataURL("image/jpeg", 0.82);
  canvas.width = 0;
  return url;
}
