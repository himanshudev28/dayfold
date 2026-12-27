"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Lock, Minus, MoveHorizontal, Plus } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { pagesRead, resumeAt } from "@/lib/books/model";
import { openPdf } from "@/lib/books/pdf";
import { useDialog } from "@/components/shell/useDialog";
import { usePlanner } from "@/lib/store";
import { GHOST, PRIMARY } from "./Dialog";

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
/** Widest a page gets at "fit width" on a large screen. */
const MAX_FIT = 900;
/** iOS refuses larger canvases. */
const MAX_PIXELS = 16_000_000;

/* The invisible text over each page, so it can be selected (from pdf.js's viewer styles) */
const TEXT_LAYER = `
.dl-textlayer{position:absolute;inset:0;overflow:clip;line-height:1;text-align:initial;transform-origin:0 0;
  -webkit-text-size-adjust:none;text-size-adjust:none;forced-color-adjust:none;--min-font-size:1;
  --text-scale-factor:calc(var(--total-scale-factor) * var(--min-font-size));--min-font-size-inv:calc(1 / var(--min-font-size))}
.dl-textlayer span,.dl-textlayer br{color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0 0}
.dl-textlayer>:not(.markedContent),.dl-textlayer .markedContent span:not(.markedContent){--font-height:0;
  font-size:calc(var(--text-scale-factor) * var(--font-height));--scale-x:1;--rotate:0deg;
  transform:rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv))}
.dl-textlayer .markedContent{display:contents}
.dl-textlayer .endOfContent{display:none}
.dl-textlayer ::selection{background:rgb(52 81 232 / 0.3);color:transparent}
`;

/** One page, drawn while it is mounted and its memory freed when it is not. */
function PdfPage({ doc, n, width, shown }: { doc: PDFDocumentProxy; n: number; width: number; shown: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number; scale: number }>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    let task: { cancel: () => void } | undefined;
    let text: { cancel: () => void } | undefined;
    void (async () => {
      try {
        const page = await doc.getPage(n);
        const canvas = canvasRef.current;
        if (gone || !canvas) return;
        const scale = width / page.getViewport({ scale: 1 }).width;
        const viewport = page.getViewport({ scale });
        setSize({ w: viewport.width, h: viewport.height, scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(MAX_PIXELS / (viewport.width * viewport.height)));
        // Drawn aside first, so zooming never shows a blank page
        const next = document.createElement("canvas");
        next.width = Math.floor(viewport.width * dpr);
        next.height = Math.floor(viewport.height * dpr);
        const render = page.render({ canvas: next, viewport, transform: [dpr, 0, 0, dpr, 0, 0] });
        task = render;
        await render.promise;
        if (gone) return;
        canvas.width = next.width;
        canvas.height = next.height;
        canvas.getContext("2d")?.drawImage(next, 0, 0);
        next.width = 0;
        canvas.dataset.drawn = "true";

        const layer = textRef.current;
        if (!layer) return;
        const { TextLayer } = await import("pdfjs-dist/legacy/build/pdf.min.mjs");
        if (gone) return;
        layer.replaceChildren();
        const words = new TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport });
        text = words;
        await words.render();
      } catch (error) {
        const name = (error as Error).name;
        if (!gone && name !== "RenderingCancelledException" && name !== "AbortException") setFailed(true);
      }
    })();
    return () => {
      gone = true;
      task?.cancel();
      text?.cancel();
    };
  }, [doc, n, width]);

  // Leaving for good: free the canvas, and what pdf.js keeps for the page (its
  // drawing list and decoded pictures), which it only drops when asked
  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (canvas) canvas.width = canvas.height = 0;
      // After the cancelled render has settled; a document already closed is free anyway
      setTimeout(() => void doc.getPage(n).then((page) => page.cleanup()).catch(() => {}), 0);
    };
  }, [doc, n]);

  return (
    <div
      data-page={n}
      aria-hidden={!shown}
      inert={!shown}
      className={shown ? "relative mx-auto shrink-0 bg-white shadow-lg" : "invisible absolute top-0 left-0 -z-10"}
      style={{
        width: size?.w ?? width,
        height: size?.h ?? width * 1.4,
        ["--total-scale-factor" as string]: size?.scale ?? 1,
        ["--scale-round-x" as string]: "1px",
        ["--scale-round-y" as string]: "1px",
      }}
    >
      <canvas ref={canvasRef} className="h-full w-full" />
      <div ref={textRef} className="dl-textlayer" />
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-[13px] text-[#0e1530]">
          This page could not be drawn.
        </p>
      )}
    </div>
  );
}

const ICON =
  "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--dl-ink-2)] hover:bg-[var(--dl-surface-2)] disabled:cursor-default disabled:opacity-35";

export default function Reader({ bookId, onClose }: { bookId: string; onClose: () => void }) {
  const { state, owner, updateBookPage, finishBook, saveNow } = usePlanner();
  const book = state.books.find((b) => b.id === bookId);
  const hash = book?.fileHash;
  /** The file, held only while its password is asked for: it can be 100 MB. */
  const [data, setData] = useState<ArrayBuffer>();
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [page, setPage] = useState(0);
  const [field, setField] = useState("");
  const [zoom, setZoom] = useState(1);
  const [room, setRoom] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; t: number }>(null);
  /** Pages read, ahead of the saved number until the debounce passes. */
  const read = useRef(book?.currentPage ?? 0);
  const [, setReadShown] = useState(0);
  const pageRef = useRef(0);
  const total = doc?.numPages ?? book?.pages ?? 1;

  /* Back closes the reader, the browser's and the phone's too */
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!window.history.state?.dayfoldReader) {
      window.history.pushState({ ...window.history.state, dayfoldReader: true }, "");
    }
    const back = () => close.current();
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const leave = useCallback(() => window.history.back(), []);
  const ref = useDialog<HTMLDivElement>(true, leave);

  const latest = useRef(0);
  const open = useCallback(
    async (bytes: ArrayBuffer, secret?: string) => {
      const run = ++latest.current;
      setError("");
      let opened: PDFDocumentProxy | undefined;
      try {
        opened = await openPdf(bytes, secret);
        const meta = hash ? await (await import("@/lib/books/db")).getMeta(owner, hash) : undefined;
        // Closed, or opened anew, meanwhile: nothing else would free this one
        if (run !== latest.current) return void opened.loadingTask.destroy();
        const at = resumeAt(opened.numPages, read.current, meta?.at, meta?.readThen);
        pageRef.current = at;
        setPage(at);
        setLocked(false);
        setData(undefined);
        setDoc(opened);
      } catch (problem) {
        void opened?.loadingTask.destroy();
        if (run !== latest.current) return;
        const reason = (problem as { reason?: string }).reason;
        const secured = reason === "password" || reason === "wrong-password";
        setLocked(secured);
        if (secured) setData(bytes);
        setError((problem as Error).message);
      }
    },
    [hash, owner],
  );

  useEffect(() => {
    if (!hash) return;
    let alive = true;
    void (async () => {
      try {
        const file = await (await import("@/lib/books/db")).getFile(owner, hash);
        const bytes = await file?.arrayBuffer();
        if (!alive) return;
        if (!bytes) return setError("The PDF is not on this device any more.");
        await open(bytes);
      } catch (problem) {
        if (alive) setError((problem as Error).message);
      }
    })();
    return () => {
      alive = false;
      latest.current += 1;
    };
  }, [hash, owner, open]);

  useEffect(() => () => void doc?.loadingTask.destroy(), [doc]);
  // Deleted on another device, or signed out, while open
  useEffect(() => {
    if (!book) close.current();
  }, [book]);

  /* Saved a moment after the turning stops, and at once on the way out */
  const save = useRef(() => {});
  save.current = () => {
    if (book && read.current > book.currentPage) updateBookPage(book.id, read.current);
    if (hash && pageRef.current) {
      void import("@/lib/books/db").then((db) =>
        db.patchMeta(owner, hash, { at: pageRef.current, readThen: read.current }).catch(() => {}),
      );
    }
  };
  useEffect(() => {
    if (!page) return;
    const t = setTimeout(() => save.current(), 600);
    return () => clearTimeout(t);
  }, [page]);
  useEffect(() => {
    // The planner's own save-on-close has already run or will not see this: write now
    const flush = () => {
      save.current();
      saveNow();
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      save.current();
    };
  }, [saveNow]);

  const goTo = useCallback(
    (to: number) => {
      const next = Math.max(1, Math.min(total, to));
      if (!doc || next === pageRef.current) return;
      read.current = pagesRead(read.current, pageRef.current, next);
      pageRef.current = next;
      setPage(next);
      scroller.current?.scrollTo({ top: 0, left: 0 });
    },
    [doc, total],
  );

  useEffect(() => setField(String(page || "")), [page]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT" || e.metaKey || e.ctrlKey || e.altKey) return;
      const step = e.key === "ArrowRight" || e.key === "PageDown" ? 1 : e.key === "ArrowLeft" || e.key === "PageUp" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      goTo(pageRef.current + step);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo]);

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const measure = () => setRoom(box.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  const width = Math.round(Math.min(MAX_FIT, Math.max(100, room - 24)) * zoom);

  /* Swipes and taps on the page. Neither acts while text is selected or the page is zoomed wider */
  const onPointerUp = (e: React.PointerEvent) => {
    const start = press.current;
    press.current = null;
    const box = scroller.current;
    if (!start || !box || window.getSelection()?.toString()) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (e.pointerType !== "mouse" && box.scrollWidth <= box.clientWidth + 1) goTo(pageRef.current + (dx < 0 ? 1 : -1));
    } else if (Math.hypot(dx, dy) < 8 && Date.now() - start.t < 400) {
      const rect = box.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      if (x < 0.28) goTo(pageRef.current - 1);
      else if (x > 0.72) goTo(pageRef.current + 1);
    }
  };

  if (!book) return null;
  const step = (dir: -1 | 1) => setZoom((z) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + dir))]);
  const near = doc ? [page - 1, page, page + 1].filter((n) => n >= 1 && n <= doc.numPages) : [];
  // Jumped past what has been read: turning pages here does not count by itself
  const ahead = page > Math.max(1, read.current);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={`Reading ${book.title}`}
      className="fixed inset-0 z-[80] flex flex-col bg-[var(--dl-bg)] text-[var(--dl-ink)] anim-in"
    >
      <style>{TEXT_LAYER}</style>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-[var(--dl-line)] bg-[var(--dl-surface)] px-3 py-2 pt-[max(8px,env(safe-area-inset-top))]">
        <button type="button" onClick={leave} aria-label="Back to the shelf" className={ICON}>
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="dl-font-display truncate text-[20px] leading-tight">{book.title}</h2>
          <p className="truncate text-[12px] text-[var(--dl-ink-3)]">{book.author}</p>
        </div>
        <div className="flex items-center gap-0.5">
          <button type="button" aria-label="Zoom out" disabled={zoom === ZOOMS[0]} onClick={() => step(-1)} className={ICON}>
            <Minus className="h-4 w-4" />
          </button>
          <span className="w-11 text-center text-[12px] font-semibold tabular-nums">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom === ZOOMS[ZOOMS.length - 1]}
            onClick={() => step(1)}
            className={ICON}
          >
            <Plus className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Fit width" title="Fit width" onClick={() => setZoom(1)} className={ICON}>
            <MoveHorizontal className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div
        ref={scroller}
        data-testid="reader-pages"
        // In focus, the browser scrolls it with Space and the up and down arrows
        tabIndex={0}
        data-autofocus
        role="region"
        aria-label="Page of the book"
        className="relative min-h-0 flex-1 overflow-auto p-3 -outline-offset-2"
        style={{ touchAction: zoom > 1 ? "auto" : "pan-y pinch-zoom" }}
        onPointerDown={(e) => {
          press.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: Date.now() } : null;
        }}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (press.current = null)}
      >
        {!doc && !error && <p role="status" className="mt-10 text-center text-[13px] text-[var(--dl-ink-3)]">Opening…</p>}
        {error && (
          <div className="mx-auto mt-10 max-w-[320px] text-center" onPointerDown={(e) => e.stopPropagation()}>
            <p role="alert" className="text-[14px] font-semibold">{error}</p>
            {locked && data && (
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void open(data, password);
                }}
              >
                <input
                  type="password"
                  aria-label="PDF password"
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="dl-input min-w-0 flex-1"
                />
                <button type="submit" disabled={!password} className={PRIMARY}>
                  <Lock className="h-4 w-4" />
                  Open
                </button>
              </form>
            )}
          </div>
        )}
        {doc && room > 0 && near.map((n) => <PdfPage key={n} doc={doc} n={n} width={width} shown={n === page} />)}
      </div>

      {doc && (
        <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-[var(--dl-line)] bg-[var(--dl-surface)] px-3 py-2 pb-[max(8px,env(safe-area-inset-bottom))]">
          <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => goTo(page - 1)} className={ICON}>
            <ChevronLeft className="h-5 w-5" />
          </button>
          <form
            className="flex items-center gap-1.5 text-[13px] tabular-nums"
            onSubmit={(e) => {
              e.preventDefault();
              const to = Number(field);
              if (Number.isInteger(to) && to >= 1) goTo(to);
              setField(String(pageRef.current));
              // Out of the field, so the keys turn and scroll pages again
              scroller.current?.focus({ preventScroll: true });
            }}
          >
            <span>Page</span>
            <input
              aria-label="Go to page"
              inputMode="numeric"
              enterKeyHint="go"
              value={field}
              onChange={(e) => setField(e.target.value.replace(/\D/g, ""))}
              onFocus={(e) => e.target.select()}
              className="dl-input !h-8 !w-16 text-center"
            />
            <span>of {doc.numPages}</span>
          </form>
          <button
            type="button"
            aria-label="Next page"
            disabled={page >= doc.numPages}
            onClick={() => goTo(page + 1)}
            className={ICON}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          {ahead && page < doc.numPages && page > 1 && (
            <button
              type="button"
              className={`${GHOST} !py-1.5 text-[12px]`}
              onClick={() => {
                read.current = page;
                setReadShown(page);
                save.current();
              }}
            >
              I&apos;ve read up to here
            </button>
          )}
          {page === doc.numPages && book.status !== "read" && (
            <button
              type="button"
              className={`${PRIMARY} !py-1.5`}
              onClick={() => {
                finishBook(book.id);
                leave();
              }}
            >
              <Check className="h-4 w-4" />
              Finish book
            </button>
          )}
        </footer>
      )}
    </div>,
    document.querySelector(".dl") ?? document.body,
  );
}
