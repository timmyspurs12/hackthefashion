"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";

export type NormalizedRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type RenderAsset = {
  /** Browser-safe preview URL for an actual provider result. */
  src: string;
  /** The same actual result as a File, used for server-side analysis. */
  file: File;
};

export type RenderPair = {
  less: RenderAsset;
  more: RenderAsset;
};

type InspectorProps = {
  view: "compare" | "change";
  renderPair: RenderPair | null;
  sourceGarmentPreview: string | null;
  volumeShift: 2 | 3 | 4;
};

type PanPoint = { x: number; y: number };
type PointerAction =
  | { kind: "select"; start: PanPoint }
  | { kind: "pan"; start: PanPoint; origin: PanPoint }
  | null;

type AnalysisResult = {
  similarityPercent: number;
  hammingDistance: number;
  bitsCompared: number;
  method: string;
  interpretation: string;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Calculate an 8×8 DCT perceptual hash from a manually selected render crop. */
async function hashRenderRegion(file: File, region: NormalizedRegion): Promise<number[]> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("This browser cannot decode the render for local analysis.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const sx = Math.min(bitmap.width - 1, Math.floor(region.x * bitmap.width));
    const sy = Math.min(bitmap.height - 1, Math.floor(region.y * bitmap.height));
    const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(region.width * bitmap.width)));
    const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(region.height * bitmap.height)));
    if (sw < 16 || sh < 16) throw new Error("Select a larger garment region before analysing.");

    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("The browser could not prepare the region for analysis.");
    context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, 32, 32);
    const pixels = context.getImageData(0, 0, 32, 32).data;
    const grayscale = new Float64Array(32 * 32);
    for (let index = 0; index < grayscale.length; index += 1) {
      const offset = index * 4;
      grayscale[index] = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2];
    }

    const basis = Array.from({ length: 8 }, (_, frequency) =>
      Array.from({ length: 32 }, (_, position) => Math.cos(((2 * position + 1) * frequency * Math.PI) / 64)),
    );
    const coefficients: number[] = [];
    for (let v = 0; v < 8; v += 1) {
      for (let u = 0; u < 8; u += 1) {
        if (u === 0 && v === 0) continue;
        let sum = 0;
        for (let y = 0; y < 32; y += 1) {
          for (let x = 0; x < 32; x += 1) {
            sum += grayscale[y * 32 + x] * basis[u][x] * basis[v][y];
          }
        }
        coefficients.push(sum);
      }
    }
    const sorted = [...coefficients].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    return coefficients.map((coefficient) => Number(coefficient > median));
  } finally {
    bitmap.close();
  }
}

function Icon({ name }: { name: "plus" | "minus" | "fit" | "move" | "crop" | "compare" | "wipe" | "analyse" }) {
  const paths: Record<typeof name, ReactNode> = {
    plus: <><path d="M12 5v14M5 12h14" /></>,
    minus: <path d="M5 12h14" />,
    fit: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 4v4H4m16 4h-4v4" /></>,
    move: <><path d="M12 3v18M3 12h18" /><path d="m8 7 4-4 4 4m-8 10 4 4 4-4M7 8l-4 4 4 4m10-8 4 4-4 4" /></>,
    crop: <><path d="M7 3v14a2 2 0 0 0 2 2h12M3 7h14a2 2 0 0 1 2 2v12" /></>,
    compare: <><rect x="3" y="4" width="8" height="16" rx="1.5" /><rect x="13" y="4" width="8" height="16" rx="1.5" /></>,
    wipe: <><path d="M4 4v16M20 4v16M4 12h16" /><path d="m9 8 3 4-3 4m6-8-3 4 3 4" /></>,
    analyse: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5M8 11h5.5M10.75 8.25v5.5" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>;
}

function ImageRegionInspector({
  src,
  label,
  onRegionChange,
}: {
  src: string;
  label: string;
  onRegionChange: (region: NormalizedRegion | null) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const pointerAction = useRef<PointerAction>(null);
  const [aspectRatio, setAspectRatio] = useState(0.78);
  const [tool, setTool] = useState<"select" | "pan">("select");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<PanPoint>({ x: 0, y: 0 });
  const [region, setRegion] = useState<NormalizedRegion | null>(null);

  const reportRegion = useCallback((nextRegion: NormalizedRegion | null) => {
    onRegionChange(nextRegion);
  }, [onRegionChange]);

  useEffect(() => {
    setRegion(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    reportRegion(null);
  }, [src, reportRegion]);

  function pointFromEvent(event: ReactPointerEvent<HTMLDivElement>): PanPoint {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
      y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
    };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (tool === "select") {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      const start = pointFromEvent(event);
      pointerAction.current = { kind: "select", start };
      setRegion({ x: start.x, y: start.y, width: 0, height: 0 });
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (zoom > 1) {
      pointerAction.current = { kind: "pan", start: { x: event.clientX, y: event.clientY }, origin: pan };
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const action = pointerAction.current;
    if (!action) return;
    if (action.kind === "select") {
      const current = pointFromEvent(event);
      const x = Math.min(action.start.x, current.x);
      const y = Math.min(action.start.y, current.y);
      setRegion({
        x,
        y,
        width: Math.abs(current.x - action.start.x),
        height: Math.abs(current.y - action.start.y),
      });
      return;
    }
    setPan({
      x: action.origin.x + event.clientX - action.start.x,
      y: action.origin.y + event.clientY - action.start.y,
    });
  }

  function finishPointer() {
    const action = pointerAction.current;
    pointerAction.current = null;
    if (action?.kind !== "select") return;
    if (!region || region.width < 0.035 || region.height < 0.035) {
      setRegion(null);
      reportRegion(null);
      return;
    }
    const bounded = {
      x: clamp(region.x, 0, 1),
      y: clamp(region.y, 0, 1),
      width: clamp(region.width, 0, 1 - region.x),
      height: clamp(region.height, 0, 1 - region.y),
    };
    setRegion(bounded);
    reportRegion(bounded);
  }

  function chooseTool(next: "select" | "pan") {
    setTool(next);
    if (next === "select") {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }

  const cropPositionX = region ? (region.x / Math.max(0.001, 1 - region.width)) * 100 : 50;
  const cropPositionY = region ? (region.y / Math.max(0.001, 1 - region.height)) * 100 : 50;

  return (
    <div className="ci-inspector">
      <div className="ci-inspector-heading">
        <div>
          <span className="ci-eyebrow">GARMENT REGION</span>
          <h4>{label}</h4>
        </div>
        <span className="ci-inspector-state">{region ? "Region selected" : "Manual inspection"}</span>
      </div>
      <div className="ci-inspector-toolbar" role="toolbar" aria-label="Image inspection tools">
        <div className="ci-tool-group">
          <button type="button" className={tool === "select" ? "is-active" : ""} onClick={() => chooseTool("select")} aria-pressed={tool === "select"}>
            <Icon name="crop" /> Select region
          </button>
          <button type="button" className={tool === "pan" ? "is-active" : ""} onClick={() => chooseTool("pan")} aria-pressed={tool === "pan"}>
            <Icon name="move" /> Pan image
          </button>
        </div>
        <div className="ci-zoom-group">
          <button type="button" onClick={() => setZoom((value) => clamp(Number((value - 0.25).toFixed(2)), 1, 3))} disabled={zoom <= 1} aria-label="Zoom out"><Icon name="minus" /></button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((value) => clamp(Number((value + 0.25).toFixed(2)), 1, 3))} disabled={zoom >= 3} aria-label="Zoom in"><Icon name="plus" /></button>
          <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} aria-label="Fit image"><Icon name="fit" /></button>
        </div>
      </div>
      <div
        ref={stageRef}
        className={`ci-region-stage ci-tool-${tool}${zoom > 1 && tool === "pan" ? " is-zoomed" : ""}`}
        style={{ aspectRatio: String(aspectRatio) }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        role="group"
        aria-label="Garment image. Drag to select a region or use pan mode to move the zoomed image."
      >
        <div className="ci-region-content" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <Image
            src={src}
            alt={`Inspection image: ${label}`}
            fill
            unoptimized
            sizes="(max-width: 900px) 90vw, 520px"
            onLoad={(event) => {
              const image = event.currentTarget;
              if (image.naturalWidth && image.naturalHeight) setAspectRatio(image.naturalWidth / image.naturalHeight);
            }}
          />
          {region && (
            <div className="ci-region-selection" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%` }}>
              <span>SELECTED REGION</span>
              <i /><i /><i /><i />
            </div>
          )}
        </div>
        {!region && <span className="ci-stage-hint">{tool === "select" ? "Drag across the garment to mark an area" : "Zoom in, then drag to move the image"}</span>}
      </div>
      <div className="ci-region-footer">
        {region ? (
          <>
            <div className="ci-crop-preview" style={{ backgroundImage: `url("${src}")`, backgroundSize: `${100 / region.width}% ${100 / region.height}%`, backgroundPosition: `${cropPositionX}% ${cropPositionY}%` }} aria-label="Selected garment region crop preview" />
            <div className="ci-region-readout">
              <strong>Selection ready</strong>
              <span>{Math.round(region.width * 100)}% × {Math.round(region.height * 100)}% of image</span>
              <button type="button" onClick={() => { setRegion(null); onRegionChange(null); }}>Clear selection</button>
            </div>
          </>
        ) : (
          <p>Select a region to inspect a detail crop. This is a manual selection, not automatic garment segmentation.</p>
        )}
      </div>
    </div>
  );
}

function EmptyRender({ letter, title, description, shift }: { letter: string; title: string; description: string; shift: string }) {
  return (
    <article className="ci-render-card">
      <div className="ci-render-head">
        <span className="ci-render-letter">{letter}</span>
        <div><h4>{title}</h4><p>Controlled visual variation</p></div>
        <strong>{shift}</strong>
      </div>
      <div className="ci-render-empty">
        <div className="ci-empty-crosshair" aria-hidden="true"><i /><i /></div>
        <span className="ci-empty-orbit" aria-hidden="true"><i /></span>
        <strong>Waiting for a real render</strong>
        <p>{description}</p>
        <small>NO PLACEHOLDER IMAGE · NO CREDIT USED</small>
      </div>
    </article>
  );
}

function ActualRenderFrame({
  src,
  alt,
  zoom,
  pan,
  onPanStart,
  onPanMove,
  onPanEnd,
}: {
  src: string;
  alt: string;
  zoom: number;
  pan: PanPoint;
  onPanStart: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPanMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPanEnd: () => void;
}) {
  return (
    <div className="ci-actual-render-frame" onPointerDown={onPanStart} onPointerMove={onPanMove} onPointerUp={onPanEnd} onPointerCancel={onPanEnd}>
      <div className="ci-actual-render-transform" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
        <Image src={src} alt={alt} fill unoptimized sizes="(max-width: 900px) 90vw, 560px" />
      </div>
      <span className="ci-pan-hint">{zoom > 1 ? "DRAG TO PAN" : "ZOOM TO INSPECT"}</span>
    </div>
  );
}

export default function ComparisonInspector({ view, renderPair, sourceGarmentPreview, volumeShift }: InspectorProps) {
  const [comparisonMode, setComparisonMode] = useState<"side-by-side" | "wipe">("side-by-side");
  const [wipePosition, setWipePosition] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<PanPoint>({ x: 0, y: 0 });
  const panPointer = useRef<{ id: number; x: number; y: number; origin: PanPoint } | null>(null);
  const [region, setRegion] = useState<NormalizedRegion | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [analysisState, setAnalysisState] = useState<"idle" | "running" | "error">("idle");
  const [analysisMessage, setAnalysisMessage] = useState("");
  const [layerOpacity, setLayerOpacity] = useState(50);

  useEffect(() => {
    setRegion(null);
    setAnalysis(null);
    setAnalysisMessage("");
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [renderPair]);

  const handleRegionChange = useCallback((nextRegion: NormalizedRegion | null) => {
    setRegion(nextRegion);
    setAnalysis(null);
    setAnalysisMessage("");
  }, []);

  function startPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (zoom <= 1 || (event.target as HTMLElement).closest("input, button, label")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    panPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: pan };
  }

  function movePan(event: ReactPointerEvent<HTMLDivElement>) {
    const start = panPointer.current;
    if (!start || start.id !== event.pointerId) return;
    setPan({ x: start.origin.x + event.clientX - start.x, y: start.origin.y + event.clientY - start.y });
  }

  function endPan() {
    panPointer.current = null;
  }

  function changeZoom(delta: number) {
    setZoom((value) => clamp(Number((value + delta).toFixed(2)), 1, 3));
    if (zoom + delta <= 1) setPan({ x: 0, y: 0 });
  }

  async function analyseRegion() {
    if (!renderPair || !region || analysisState === "running") return;
    setAnalysisState("running");
    setAnalysis(null);
    setAnalysisMessage("");
    try {
      // The actual provider result files are already in this browser state.
      // Hash them locally; do not upload them again for analysis.
      const [hashA, hashB] = await Promise.all([
        hashRenderRegion(renderPair.less.file, region),
        hashRenderRegion(renderPair.more.file, region),
      ]);
      const hammingDistance = hashA.reduce((distance, bit, index) => distance + (bit === hashB[index] ? 0 : 1), 0);
      const bitsCompared = hashA.length;
      const similarityPercent = Math.round(((bitsCompared - hammingDistance) / bitsCompared) * 100);
      setAnalysis({
        similarityPercent,
        hammingDistance,
        bitsCompared,
        method: "Local pHash · 8×8 DCT",
        interpretation: "This compares low-frequency visual patterns in the same normalized crop of the two supplied renders.",
      });
      setAnalysisState("idle");
    } catch (error) {
      setAnalysisState("error");
      setAnalysisMessage(error instanceof Error ? error.message : "The region analysis failed. Try again.");
    }
  }

  if (view === "compare") {
    return (
      <div className="ci-workspace">
        <div className="ci-toolbar">
          <div className="ci-mode-switch" role="group" aria-label="Comparison layout">
            <button type="button" className={comparisonMode === "side-by-side" ? "is-active" : ""} onClick={() => setComparisonMode("side-by-side")} aria-pressed={comparisonMode === "side-by-side"}>
              <Icon name="compare" /> Side by side
            </button>
            <button type="button" className={comparisonMode === "wipe" ? "is-active" : ""} onClick={() => setComparisonMode("wipe")} disabled={!renderPair} aria-pressed={comparisonMode === "wipe"} title={renderPair ? "Reveal one render against the other" : "Available after both genuine renders are available"}>
              <Icon name="wipe" /> Wipe
            </button>
          </div>
          <div className="ci-zoom-tools" aria-label="Comparison zoom controls">
            <button type="button" onClick={() => changeZoom(-0.25)} disabled={!renderPair || zoom <= 1} aria-label="Zoom out"><Icon name="minus" /></button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => changeZoom(0.25)} disabled={!renderPair || zoom >= 3} aria-label="Zoom in"><Icon name="plus" /></button>
            <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} disabled={!renderPair} aria-label="Fit images"><Icon name="fit" /></button>
          </div>
        </div>

        {renderPair && comparisonMode === "wipe" ? (
          <div className="ci-wipe-block">
            <div className="ci-wipe-stage" onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan}>
              <div className="ci-wipe-base" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}><Image src={renderPair.less.src} alt="Less-volume Clothsy result" fill unoptimized sizes="(max-width: 900px) 90vw, 900px" /></div>
              <div className="ci-wipe-overlay" style={{ clipPath: `inset(0 ${100 - wipePosition}% 0 0)`, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}><Image src={renderPair.more.src} alt="More-volume Clothsy result" fill unoptimized sizes="(max-width: 900px) 90vw, 900px" /></div>
              <div className="ci-wipe-divider" style={{ left: `${wipePosition}%` }}><span>DRAG</span></div>
              <label className="ci-wipe-input-label">Reveal comparison</label>
              <input className="ci-wipe-input" type="range" min="5" max="95" value={wipePosition} onChange={(event) => setWipePosition(Number(event.target.value))} aria-label="Move comparison reveal divider" />
              <span className="ci-wipe-tag ci-wipe-tag-a">LESS VOLUME</span>
              <span className="ci-wipe-tag ci-wipe-tag-b">MORE VOLUME</span>
            </div>
            <p className="ci-helper-copy">Move the divider to reveal each actual output. Drag either image after zooming to inspect the same area.</p>
          </div>
        ) : (
          <div className="ci-side-grid">
            {renderPair ? (
              <>
                <article className="ci-render-card">
                  <div className="ci-render-head"><span className="ci-render-letter">A</span><div><h4>Less volume</h4><p>Controlled visual variation</p></div><strong>−{volumeShift}%</strong></div>
                  <ActualRenderFrame src={renderPair.less.src} alt="Actual Clothsy result with less simulated volume" zoom={zoom} pan={pan} onPanStart={startPan} onPanMove={movePan} onPanEnd={endPan} />
                </article>
                <article className="ci-render-card">
                  <div className="ci-render-head"><span className="ci-render-letter">B</span><div><h4>More volume</h4><p>Controlled visual variation</p></div><strong>+{volumeShift}%</strong></div>
                  <ActualRenderFrame src={renderPair.more.src} alt="Actual Clothsy result with more simulated volume" zoom={zoom} pan={pan} onPanStart={startPan} onPanMove={movePan} onPanEnd={endPan} />
                </article>
              </>
            ) : (
              <>
                <EmptyRender letter="A" title="Less volume" description="The first genuine Clothsy output will appear here when the provider is connected." shift={`−${volumeShift}%`} />
                <EmptyRender letter="B" title="More volume" description="The paired Clothsy output will appear here. DRAPE will not fill this space with a mock render." shift={`+${volumeShift}%`} />
              </>
            )}
          </div>
        )}
        {!renderPair && <p className="ci-lock-note">Zoom, pan and wipe comparison unlock when both genuine Clothsy images are available. No placeholder renders are used.</p>}
      </div>
    );
  }

  const inspectSource = renderPair ? renderPair.less.src : sourceGarmentPreview;
  const inspectLabel = renderPair ? "Render A · Less volume" : "Seller garment · Source image";

  return (
    <div className="ci-change-workspace">
      <div className="ci-change-intro">
        <div><span className="ci-eyebrow">IMAGE DIFFERENCE ANALYSIS</span><h4>Inspect the garment region.</h4><p>{renderPair ? "Mark the same garment area in the first render. DRAPE will compare the corresponding crop in both genuine outputs." : "Inspect the seller’s garment photo now. The two-render consistency analysis stays locked until genuine Clothsy outputs exist."}</p></div>
        <span className={`ci-analysis-state${renderPair ? " is-ready" : ""}`}><i />{renderPair ? "Two results available" : "Waiting for two results"}</span>
      </div>

      {renderPair && (
        <div className="ci-layer-compare">
          <div className="ci-layer-stage">
            <Image src={renderPair.less.src} alt="Less-volume Clothsy result beneath the layer" fill unoptimized sizes="(max-width: 900px) 90vw, 720px" />
            <div className="ci-layer-overlay" style={{ opacity: layerOpacity / 100 }}>
              <Image src={renderPair.more.src} alt="More-volume Clothsy result overlay" fill unoptimized sizes="(max-width: 900px) 90vw, 720px" />
            </div>
            <span className="ci-layer-tag ci-layer-tag-a">LESS VOLUME</span>
            <span className="ci-layer-tag ci-layer-tag-b">MORE VOLUME · {layerOpacity}%</span>
          </div>
          <label className="ci-opacity-control">
            <span>Change-layer opacity</span>
            <input type="range" min="0" max="100" step="1" value={layerOpacity} onChange={(event) => setLayerOpacity(Number(event.target.value))} />
            <strong>{layerOpacity}%</strong>
          </label>
        </div>
      )}

      {inspectSource ? (
        <ImageRegionInspector src={inspectSource} label={inspectLabel} onRegionChange={handleRegionChange} />
      ) : (
        <div className="ci-inspector-empty"><strong>Garment image not selected</strong><p>Add the seller’s garment photo in Source images. You’ll be able to zoom in and select a detail region here.</p></div>
      )}

      <div className="ci-analysis-rail">
        <div className="ci-analysis-copy">
          <span className="ci-eyebrow">PERCEPTUAL CHECK</span>
          <strong>{analysis ? `${analysis.similarityPercent}% regional similarity` : "No similarity score yet"}</strong>
          <p>{analysis ? `${analysis.method}: ${analysis.hammingDistance} of ${analysis.bitsCompared} perceptual bits differ. ${analysis.interpretation}` : renderPair ? "Select a garment region to compare the corresponding area in both real outputs." : "This measure is calculated only from two real render files. Selecting a region in the source photo is for inspection only."}</p>
        </div>
        <button className="ci-analyse-button" type="button" onClick={analyseRegion} disabled={!renderPair || !region || analysisState === "running"}>
          {analysisState === "running" ? "Analysing region…" : "Analyse selected region"}<Icon name="analyse" />
        </button>
      </div>
      {analysisMessage && <p className="ci-analysis-error" role="alert">{analysisMessage}</p>}
      <p className="ci-analysis-disclaimer">Analysis runs locally in this browser; the render files are not uploaded again. Perceptual similarity is a low-level image comparison, not a judgement of garment identity, visual accuracy, physical sizing or fit.</p>
    </div>
  );
}
