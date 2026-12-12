import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AlertCircle, Loader2 } from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfCanvasViewerProps {
  /** Remote or same-origin URL returning application/pdf bytes */
  url?: string;
  /** Local File object (e.g. from file input or drag-and-drop) */
  file?: File | null;
  /** Zoom percentage (default 100 = fit container width) */
  zoom?: number;
  className?: string;
}

interface PageCanvasProps {
  pdf: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  totalPages: number;
  containerWidth: number;
  zoom: number;
}

function PdfPageCanvas({
  pdf,
  pageNumber,
  totalPages,
  containerWidth,
  zoom,
}: PageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    async function renderPage() {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;

      const canvas = canvasRef.current;
      if (!canvas) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const availableWidth = Math.max(260, containerWidth - 32);
      const fitScale = availableWidth / baseViewport.width;
      const cssScale = fitScale * (zoom / 100);
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

      const viewport = page.getViewport({ scale: cssScale * dpr });
      const cssWidth = Math.round(baseViewport.width * cssScale);
      const cssHeight = Math.round(baseViewport.height * cssScale);

      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      renderTask = page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      });

      try {
        await renderTask.promise;
      } catch (err: unknown) {
        const name = err instanceof Error ? err.name : '';
        if (name !== 'RenderingCancelledException' && !cancelled) {
          console.error('PDF page render error:', err);
        }
      }
    }

    renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore cancellation errors during cleanup
        }
      }
    };
  }, [pdf, pageNumber, containerWidth, zoom]);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <canvas
        ref={canvasRef}
        className="block rounded-md bg-white shadow-sm ring-1 ring-slate-900/10 dark:ring-white/10"
      />
      {totalPages > 1 && (
        <span className="text-[11px] font-mono tabular-nums text-slate-400">
          Page {pageNumber} of {totalPages}
        </span>
      )}
    </div>
  );
}

export function PdfCanvasViewer({
  url,
  file,
  zoom = 100,
  className = '',
}: PdfCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(560);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.floor(el.clientWidth);
      if (next > 0) setContainerWidth(next);
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    const controller = new AbortController();

    async function loadPdf() {
      setLoading(true);
      setError(null);
      setPdfDoc(null);
      setNumPages(0);

      try {
        let bytes: Uint8Array;
        if (file) {
          const buf = await file.arrayBuffer();
          bytes = new Uint8Array(buf);
        } else if (url) {
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) {
            throw new Error(`Unable to load PDF document (HTTP ${res.status}).`);
          }
          const buf = await res.arrayBuffer();
          bytes = new Uint8Array(buf);
        } else {
          throw new Error('No PDF document source provided.');
        }

        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({ data: bytes });
        const doc = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }

        setPdfDoc(doc);
        setNumPages(doc.numPages);
      } catch (err: unknown) {
        if (cancelled) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Failed to render PDF document.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPdf();

    return () => {
      cancelled = true;
      controller.abort();
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [url, file]);

  return (
    <div
      ref={containerRef}
      className={`w-full h-full overflow-auto bg-slate-100/80 dark:bg-slate-950/70 ${className}`}
    >
      {loading && (
        <div className="h-full min-h-[240px] flex flex-col items-center justify-center gap-2.5 text-slate-500 dark:text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-[#5145E5]" />
          <span className="text-xs font-medium">Rendering PDF document...</span>
        </div>
      )}

      {!loading && error && (
        <div className="h-full min-h-[240px] flex flex-col items-center justify-center gap-2 px-6 text-center text-red-600 dark:text-red-400">
          <AlertCircle className="w-5 h-5" />
          <p className="text-xs font-medium">{error}</p>
        </div>
      )}

      {!loading && !error && pdfDoc && numPages > 0 && (
        <div className="p-4 flex flex-col items-center gap-4 min-w-max">
          {Array.from({ length: numPages }, (_, idx) => (
            <PdfPageCanvas
              key={idx + 1}
              pdf={pdfDoc}
              pageNumber={idx + 1}
              totalPages={numPages}
              containerWidth={containerWidth}
              zoom={zoom}
            />
          ))}
        </div>
      )}
    </div>
  );
}
