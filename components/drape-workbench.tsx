"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

type UploadKind = "person" | "garment";
type ApiState = "checking" | "waiting-for-credentials" | "adapter-pending";
type Notice = { kind: "info" | "error" | "success"; text: string } | null;

const MAX_BROWSER_EDGE = 1800;
const MAX_BROWSER_BYTES = 1_850_000;

async function buildIdempotencyKey(
  person: File,
  garment: File,
  garmentTitle: string,
  volumeShift: number,
): Promise<string> {
  const [personDigest, garmentDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", await person.arrayBuffer()),
    crypto.subtle.digest("SHA-256", await garment.arrayBuffer()),
  ]);
  const hexOf = (digest: ArrayBuffer) =>
    Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const requestIdentity = JSON.stringify({
    version: 1,
    person: hexOf(personDigest),
    garment: hexOf(garmentDigest),
    title: garmentTitle.trim(),
    volumeShift,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(requestIdentity));
  return `drape-${hexOf(digest)}`;
}

async function compressForUpload(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (typeof createImageBitmap !== "function") {
    if (file.size <= MAX_BROWSER_BYTES) return file;
    throw new Error("This browser cannot compress the image. Choose a smaller photo or use a supported browser.");
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_BROWSER_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("This browser could not prepare the image. Try another image.");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("The image could not be compressed."))),
      "image/jpeg",
      0.84,
    );
  });
  if (blob.size > MAX_BROWSER_BYTES) {
    throw new Error("This image is still too large. Choose a smaller photo or crop it first.");
  }
  const safeName = file.name.replace(/\.[^.]+$/, "") || "photo";
  return new File([blob], `${safeName}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}

function ArrowIcon({ diagonal = false }: { diagonal?: boolean }) {
  return diagonal ? (
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 15 15 5M6 5h9v9" /></svg>
  ) : (
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10h12m-5-5 5 5-5 5" /></svg>
  );
}

function UploadIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L7.8 8.2M12 4l4.2 4.2M4.5 15.5v3A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-3" /></svg>;
}

function PersonIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="3.2" /><path d="M5.5 20c.4-4 2.6-6 6.5-6s6.1 2 6.5 6" /></svg>;
}

function GarmentIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 4 2 4-2 4 3-2.2 4-2.1-1.2V20H8.3V9.8L6.2 11 4 7z" /><path d="M9 4.5c.3 1.4 1.3 2.2 3 2.2s2.7-.8 3-2.2" /></svg>;
}

function LockIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>;
}

function UploadCard({
  kind,
  file,
  preview,
  busy,
  onFile,
  onClear,
  onError,
}: {
  kind: UploadKind;
  file: File | null;
  preview: string | null;
  busy: boolean;
  onFile: (file: File) => void;
  onClear: () => void;
  onError: (message: string) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const inputId = `asset-${kind}`;
  const isPerson = kind === "person";

  async function accept(fileToAccept: File) {
    setPreparing(true);
    try {
      onFile(await compressForUpload(fileToAccept));
    } catch (error) {
      onError(error instanceof Error ? error.message : "The image could not be prepared.");
    } finally {
      setPreparing(false);
    }
  }

  return (
    <article className={`asset-card${file ? " has-file" : ""}${dragging ? " is-dragging" : ""}`}>
      <div className="asset-card-head">
        <div className="asset-kind-icon">{isPerson ? <PersonIcon /> : <GarmentIcon />}</div>
        <div className="asset-kind-copy">
          <h3>{isPerson ? "Your photo" : "Garment photo"}</h3>
          <p>{isPerson ? "Full-length works best" : "Listing, hanger or flat-lay"}</p>
        </div>
        <span className={`asset-state${file ? " is-ready" : ""}`}><i />{file ? "Ready" : "Required"}</span>
      </div>

      {!file ? (
        <label
          className="asset-drop"
          htmlFor={inputId}
          onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => { event.preventDefault(); setDragging(false); }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const dropped = event.dataTransfer.files?.[0];
            if (dropped) void accept(dropped);
          }}
        >
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            capture={isPerson ? "user" : undefined}
            disabled={busy || preparing}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              if (chosen) void accept(chosen);
              event.currentTarget.value = "";
            }}
          />
          <span className="asset-upload-mark"><UploadIcon /></span>
          <span className="asset-drop-main">{preparing ? "Preparing image…" : "Drop image or browse"}</span>
          <span className="asset-drop-sub">JPG, PNG, WebP or AVIF <b>—</b> Max 2 MB after compression</span>
          <span className="asset-drop-corner" aria-hidden="true" />
        </label>
      ) : (
        <div className="asset-file">
          {preview ? <Image src={preview} alt={isPerson ? "Selected person photo" : "Selected garment photo"} width={320} height={420} unoptimized /> : <div className="asset-file-fallback">{isPerson ? <PersonIcon /> : <GarmentIcon />}</div>}
          <div className="asset-file-info">
            <strong title={file.name}>{file.name}</strong>
            <span>{(file.size / 1024).toFixed(0)} KB · compressed and ready</span>
            <span className="asset-file-ready"><i /> Image selected</span>
          </div>
          <button className="asset-remove" type="button" onClick={onClear} aria-label={`Remove ${isPerson ? "person" : "garment"} photo`}>×</button>
        </div>
      )}
    </article>
  );
}

export default function DrapeWorkbench() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [personFile, setPersonFile] = useState<File | null>(null);
  const [garmentFile, setGarmentFile] = useState<File | null>(null);
  const [personPreview, setPersonPreview] = useState<string | null>(null);
  const [garmentPreview, setGarmentPreview] = useState<string | null>(null);
  const [garmentTitle, setGarmentTitle] = useState("");
  const [volumeShift, setVolumeShift] = useState<2 | 3 | 4>(3);
  const [consent, setConsent] = useState(false);
  const [apiState, setApiState] = useState<ApiState>("checking");
  const [notice, setNotice] = useState<Notice>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeView, setActiveView] = useState<"compare" | "change">("compare");
  const objectUrls = useRef<string[]>([]);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("drape-theme");
    if (savedTheme === "dark" || savedTheme === "light") setTheme(savedTheme);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.drapeTheme = theme;
  }, [theme]);

  useEffect(() => {
    let active = true;
    fetch("/api/status", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { state?: ApiState }) => {
        if (active) setApiState(data.state ?? "waiting-for-credentials");
      })
      .catch(() => { if (active) setApiState("waiting-for-credentials"); });
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    for (const url of objectUrls.current) URL.revokeObjectURL(url);
  }, []);

  const uploadedCount = Number(Boolean(personFile)) + Number(Boolean(garmentFile));
  const readyToSubmit = useMemo(
    () => Boolean(personFile && garmentFile && consent && !submitting),
    [personFile, garmentFile, consent, submitting],
  );

  function setUpload(kind: UploadKind, file: File) {
    const preview = URL.createObjectURL(file);
    objectUrls.current.push(preview);
    if (kind === "person") {
      if (personPreview) URL.revokeObjectURL(personPreview);
      setPersonFile(file);
      setPersonPreview(preview);
    } else {
      if (garmentPreview) URL.revokeObjectURL(garmentPreview);
      setGarmentFile(file);
      setGarmentPreview(preview);
    }
    setNotice(null);
  }

  function clearUpload(kind: UploadKind) {
    if (kind === "person") {
      if (personPreview) URL.revokeObjectURL(personPreview);
      setPersonFile(null);
      setPersonPreview(null);
    } else {
      if (garmentPreview) URL.revokeObjectURL(garmentPreview);
      setGarmentFile(null);
      setGarmentPreview(null);
    }
  }

  function resetStudio() {
    if (personPreview) URL.revokeObjectURL(personPreview);
    if (garmentPreview) URL.revokeObjectURL(garmentPreview);
    setPersonFile(null);
    setGarmentFile(null);
    setPersonPreview(null);
    setGarmentPreview(null);
    setGarmentTitle("");
    setVolumeShift(3);
    setConsent(false);
    setNotice(null);
    setActiveView("compare");
  }

  async function handlePrepareComparison() {
    if (!personFile || !garmentFile || !consent || submitting) return;
    setSubmitting(true);
    setNotice({ kind: "info", text: "Checking both photos locally. No image is sent until the Clothsy adapter is verified." });
    try {
      const form = new FormData();
      form.set("personPhoto", personFile);
      form.set("garmentPhoto", garmentFile);
      form.set("garmentTitle", garmentTitle.trim());
      form.set("consent", "true");
      form.set("volumeShift", String(volumeShift));
      const idempotencyKey = await buildIdempotencyKey(personFile, garmentFile, garmentTitle, volumeShift);
      const response = await fetch("/api/try-on", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: form,
      });
      const result = await response.json() as { code?: string; message?: string };
      if (!response.ok) {
        setNotice({
          kind: response.status === 503 || response.status === 501 ? "info" : "error",
          text: result.message ?? "The comparison could not be prepared.",
        });
        return;
      }
      setNotice({ kind: "success", text: "Both images passed local preparation." });
    } catch {
      setNotice({ kind: "error", text: "The request failed before it reached the try-on service. Check your connection and try again." });
    } finally {
      setSubmitting(false);
    }
  }

  const apiLabel = apiState === "checking"
    ? "Checking provider"
    : apiState === "adapter-pending"
      ? "Credentials detected · adapter pending"
      : "Provider not connected";

  return (
    <main className="studio-shell" id="top" data-theme={theme}>
      <div className="hero-frame">
      <section className="hero-shell" aria-labelledby="hero-title">
        <header className="topbar">
          <a className="brand-lockup" href="#top" aria-label="DRAPE home">
            <span className="brand-symbol" aria-hidden="true"><i /><i /><i /></span>
            <span className="brand-name">drape<span>.</span></span>
          </a>
          <nav className="top-nav" aria-label="Main navigation">
            <a className="top-nav-active" href="#how-it-works">The idea</a>
            <a href="#studio">Studio</a>
            <a href="#integrity">Our promise</a>
          </nav>
          <div className="topbar-actions">
            <span className={`provider-status provider-${apiState}`}><i />{apiLabel}</span>
            <button
              className="theme-toggle"
              type="button"
              onClick={() => {
                const nextTheme = theme === "light" ? "dark" : "light";
                window.localStorage.setItem("drape-theme", nextTheme);
                setTheme(nextTheme);
              }}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              aria-pressed={theme === "dark"}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            >
              {theme === "light" ? (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.1A8.4 8.4 0 0 1 8.9 3.8 8.8 8.8 0 1 0 20.2 15.1Z" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>
              )}
              <span>{theme === "light" ? "Dark mode" : "Light mode"}</span>
            </button>
            <a className="nav-cta" href="#studio">Get started <ArrowIcon /></a>
          </div>
        </header>

        <div className="hero-copy-wrap">
          <div className="hero-headline-block">
            <p className="hero-overline"><span className="hero-live-dot" /> A NEW WAY TO LOOK AT PRE-LOVED FASHION</p>
            <h1 id="hero-title">See the piece.<br /><em>Before it’s yours.</em></h1>
          </div>
          <div className="hero-side-copy">
            <p>Second-hand listings rarely show the whole story. Bring your photo and the seller’s garment image together, then explore two controlled visual variations.</p>
            <a href="#studio" className="hero-cta">Create a comparison <ArrowIcon /></a>
            <div className="hero-footnote"><span>VISUAL TRY-ON</span><i /><span>NOT A FIT PREDICTION</span></div>
          </div>
        </div>

        <div className="hero-art-wrap" aria-label="Fashion garment studies">
          <div className="hero-garment-cards">
            <a className="hero-garment-card hero-garment-card-left" href="#studio" aria-label="Explore the studio — charcoal wool coat">
              <Image
                src="/images/drape-coat-study.webp"
                alt="Charcoal wool double-breasted overcoat on a hanger"
                fill
                priority
                quality={94}
                sizes="(max-width: 620px) 36vw, (max-width: 1120px) 30vw, 285px"
              />
              <span className="hero-garment-card-meta"><small>OUTERWEAR / 01</small><strong>Charcoal wool coat</strong></span>
              <span className="hero-garment-card-mark" aria-hidden="true">↗</span>
            </a>
            <a className="hero-garment-card hero-garment-card-center" href="#studio" aria-label="Explore the studio — cobalt utility jacket">
              <Image
                src="/images/drape-cobalt-jacket.webp"
                alt="Cobalt blue wool utility jacket on a dress form"
                fill
                priority
                quality={94}
                sizes="(max-width: 620px) 40vw, (max-width: 1120px) 34vw, 330px"
              />
              <span className="hero-garment-card-meta"><small>FEATURED PIECE / 02</small><strong>Cobalt utility jacket</strong></span>
              <span className="hero-garment-card-mark" aria-hidden="true">↗</span>
            </a>
            <a className="hero-garment-card hero-garment-card-right" href="#studio" aria-label="Explore the studio — silver shirt and denim">
              <Image
                src="/images/drape-silver-shirt-denim.webp"
                alt="Silver satin shirt with dark indigo denim"
                fill
                quality={94}
                sizes="(max-width: 620px) 36vw, (max-width: 1120px) 30vw, 285px"
              />
              <span className="hero-garment-card-meta"><small>SHIRTING / 03</small><strong>Silver satin and denim</strong></span>
              <span className="hero-garment-card-mark" aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
        <div className="hero-image-credit"><span>DRAPE / A SECOND LOOK</span><span>GARMENT STUDY — 001</span></div>
      </section>
      <a className="scroll-medallion" href="#how-it-works" aria-label="Explore how DRAPE works">
        <span>EXPLORE DRAPE</span><b>↓</b>
      </a>
      </div>

      <div className="page-wrap">
        <section className="feature-section" id="how-it-works" aria-labelledby="feature-title">
          <div className="feature-copy">
            <h2 id="feature-title">A better look at the pieces you find.</h2>
            <p>Not every great find is photographed on a model. DRAPE is made for the hanger shots, flat-lays and quick listing photos that make second-hand shopping feel uncertain.</p>
            <a href="#studio" className="light-cta">Explore the studio <ArrowIcon /></a>
          </div>
          <div className="feature-grid">
            <article className="feature-card feature-card-photo">
              <Image src="/images/drape-editorial-hero.webp" alt="Fashion editorial portrait in a sculptural charcoal coat" fill sizes="(max-width: 720px) 100vw, 420px" />
              <div className="feature-photo-overlay" />
              <div className="feature-card-copy feature-card-copy-light"><span>YOUR PHOTO</span><h3>Start with a view of you.</h3></div>
              <span className="feature-corner-mark">01</span>
            </article>
            <article className="feature-card feature-card-soft">
              <div className="feature-garment-mark" aria-hidden="true"><span className="garment-line garment-line-one" /><span className="garment-line garment-line-two" /><span className="garment-line garment-line-three" /></div>
              <div className="feature-card-copy"><span>THE LISTING</span><h3>Use the photo the seller posted.</h3><p>Flat-lay, hanger or product shot.</p></div>
            </article>
            <article className="feature-card feature-card-dark">
              <div className="feature-orbit-mark" aria-hidden="true"><i /><i /><i /></div>
              <div className="feature-card-copy feature-card-copy-light"><span>TWO VARIATIONS</span><h3>Compare two visual volumes.</h3><p>One controlled adjustment, shown two ways.</p></div>
              <span className="feature-corner-mark">02</span>
            </article>
            <article className="feature-card feature-card-soft feature-card-plain">
              <div className="feature-check-mark" aria-hidden="true">↗</div>
              <div className="feature-card-copy"><span>HONEST BY DESIGN</span><h3>Visual context, not fit advice.</h3><p>No invented measurements or size promises.</p></div>
            </article>
          </div>
        </section>

        <section className="principles-section" id="integrity" aria-labelledby="principles-title">
          <div className="principles-heading">
            <h2 id="principles-title">More context.<br /><em>Less guesswork.</em></h2>
            <p>DRAPE helps you picture a piece on you. It does not claim to know how a garment will physically fit.</p>
          </div>
          <div className="principle-rail">
            <div><strong>02</strong><span>source photographs</span><p>You + the listing.</p></div>
            <div><strong>02</strong><span>visual variations</span><p>Less and more volume.</p></div>
            <div><strong>0</strong><span>fit predictions</span><p>We keep the limit clear.</p></div>
          </div>
        </section>

        <section className="studio-section" id="studio" aria-labelledby="studio-title">
          <div className="studio-intro">
            <div>
              <p className="studio-kicker">THE DRAPE STUDIO</p>
              <h2 id="studio-title">Build your comparison<span>.</span></h2>
              <p>Two photographs in. Two clearly labelled visual variations to inspect.</p>
            </div>
            <div className="studio-intro-actions">
              <div className="studio-progress" aria-label={`${uploadedCount} of 2 source photos selected`}>
                <div className="progress-copy"><span>Source images</span><strong>{uploadedCount}<small> / 2</small></strong></div>
                <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={2} aria-valuenow={uploadedCount} aria-label="Source images added"><span style={{ width: `${uploadedCount * 50}%` }} /></div>
                <span className="progress-hint">{uploadedCount === 2 ? "Both sources added" : `${2 - uploadedCount} more ${2 - uploadedCount === 1 ? "image" : "images"} to add`}</span>
              </div>
              <button className="reset-button" type="button" onClick={resetStudio}>Reset studio <span>↺</span></button>
            </div>
          </div>

          <div className="workspace-layout">
            <section className="source-panel panel" aria-labelledby="source-title">
              <div className="panel-heading">
                <div><span className="panel-kicker">YOUR INPUTS</span><h3 id="source-title">Source images</h3></div>
                <span className="panel-count">{uploadedCount.toString().padStart(2, "0")} / 02</span>
              </div>

              <div className="upload-stack">
                <UploadCard kind="person" file={personFile} preview={personPreview} busy={submitting} onFile={(file) => setUpload("person", file)} onClear={() => clearUpload("person")} onError={(text) => setNotice({ kind: "error", text })} />
                <UploadCard kind="garment" file={garmentFile} preview={garmentPreview} busy={submitting} onFile={(file) => setUpload("garment", file)} onClear={() => clearUpload("garment")} onError={(text) => setNotice({ kind: "error", text })} />
              </div>

              <div className="form-divider" />
              <div className="field-block">
                <label htmlFor="garment-title">Name this piece <span>OPTIONAL</span></label>
                <input id="garment-title" type="text" value={garmentTitle} onChange={(event) => setGarmentTitle(event.target.value)} placeholder="e.g. Vintage leather jacket" maxLength={120} />
              </div>

              <div className="volume-control">
                <div className="volume-heading"><div><h4>Simulated volume</h4><p>Set the visual difference between both previews.</p></div><strong>±{volumeShift}<small>%</small></strong></div>
                <input aria-label="Simulated volume adjustment" type="range" min="2" max="4" step="1" value={volumeShift} onChange={(event) => setVolumeShift(Number(event.target.value) as 2 | 3 | 4)} />
                <div className="range-labels"><span>Subtle</span><span>More visible</span></div>
                <div className="variation-pills"><span>−{volumeShift}% volume</span><span>+{volumeShift}% volume</span></div>
              </div>

              <div className="consent-row">
                <label className="consent-control">
                  <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
                  <span className="checkmark" aria-hidden="true" />
                  <span>I confirm the person is an adult and I have permission to use this photo.</span>
                </label>
                <p><LockIcon /> Your images remain private until processing is enabled.</p>
              </div>

              <button className="primary-action" type="button" disabled={!readyToSubmit} onClick={handlePrepareComparison}>
                <span>{submitting ? "Preparing images…" : "Prepare comparison"}</span>
                {!submitting ? <ArrowIcon /> : <span className="button-loader" aria-hidden="true" />}
              </button>
              <p className="action-caption">No checkout. No physical-fit prediction.</p>
              {notice && (
                <div className={`notice notice-${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
                  <span className="notice-icon" aria-hidden="true">{notice.kind === "error" ? "!" : notice.kind === "success" ? "✓" : "i"}</span>
                  <p>{notice.text}</p>
                  <button type="button" aria-label="Dismiss notice" onClick={() => setNotice(null)}>×</button>
                </div>
              )}
            </section>

            <section className="canvas-panel panel" aria-labelledby="canvas-title">
              <div className="canvas-panel-heading">
                <div><span className="panel-kicker">THE PREVIEW</span><h3 id="canvas-title">Comparison canvas</h3></div>
                <div className="canvas-controls" role="group" aria-label="Preview mode">
                  <button type="button" className={activeView === "compare" ? "active" : ""} onClick={() => setActiveView("compare")}>Compare</button>
                  <button type="button" className={activeView === "change" ? "active" : ""} onClick={() => setActiveView("change")}>Change layer</button>
                </div>
              </div>

              {activeView === "compare" ? (
                <div className="render-grid">
                  <article className="render-card">
                    <div className="render-card-head"><div><span className="render-index">A</span><div><h4>Less volume</h4><p>Controlled visual variation</p></div></div><span className="render-value">−{volumeShift}%</span></div>
                    <div className="render-well">
                      <span className="render-coordinate">DR / A</span>
                      <div className="render-crosshair" aria-hidden="true"><i /><i /></div>
                      <div className="render-empty-content"><span className="render-orbit"><span /></span><strong>{personFile && garmentFile ? "Ready for a live render" : "Your preview starts here"}</strong><p>{personFile && garmentFile ? "Both source images are in place. Connect Clothsy to generate this variation." : "Add your photo and the garment listing to prepare this canvas."}</p></div>
                      <span className="render-well-footer">AWAITING CLOTHSY IMAGE</span>
                    </div>
                    <p className="render-caption">A smaller-looking volume simulation</p>
                  </article>
                  <article className="render-card render-card-accent">
                    <div className="render-card-head"><div><span className="render-index">B</span><div><h4>More volume</h4><p>Controlled visual variation</p></div></div><span className="render-value">+{volumeShift}%</span></div>
                    <div className="render-well">
                      <span className="render-coordinate">DR / B</span>
                      <div className="render-crosshair" aria-hidden="true"><i /><i /></div>
                      <div className="render-empty-content"><span className="render-orbit render-orbit-blue"><span /></span><strong>{personFile && garmentFile ? "Ready for a live render" : "Your second view"}</strong><p>{personFile && garmentFile ? "The paired variation will appear here after the provider returns a real image." : "The second canvas will show the alternate visual variation."}</p></div>
                      <span className="render-well-footer">AWAITING CLOTHSY IMAGE</span>
                    </div>
                    <p className="render-caption">A larger-looking volume simulation</p>
                  </article>
                </div>
              ) : (
                <div className="change-workspace">
                  <div className="change-layers" aria-hidden="true"><span className="layer layer-back" /><span className="layer layer-front" /><span className="layer-axis" /></div>
                  <div><span className="panel-kicker">IMAGE DIFFERENCE ANALYSIS</span><h4>Inspect what changed.</h4><p>This view will compare the garment region after two genuine Clothsy renders are available. No difference score is shown before that comparison exists.</p></div>
                </div>
              )}

              <div className="canvas-bottomline"><span><i /> Preview engine: {apiState === "checking" ? "checking" : "not yet connected"}</span><span>SIMULATED VOLUME ≠ GARMENT SIZE</span></div>
              <div className="integrity-card">
                <span className="integrity-symbol">↗</span>
                <div><strong>Visual fidelity, not fit prediction.</strong><p>Clothsy provides a visual try-on. DRAPE’s ± volume setting is a controlled image simulation, not a size measurement or physical fit assessment.</p></div>
                <span className="integrity-status">Provider pending</span>
              </div>
            </section>
          </div>
        </section>

        <section className="method-strip" aria-label="How to use DRAPE">
          <div><span>01</span><strong>Bring the listing</strong><p>Use the photos the seller actually posted.</p></div>
          <div><span>02</span><strong>See two variations</strong><p>Compare controlled visual volume changes.</p></div>
          <div><span>03</span><strong>Decide with context</strong><p>Use the preview as visual reference, not fit advice.</p></div>
        </section>

        <footer className="app-footer"><a href="#top">drape<span>.</span></a><span>Made for a better second look at pre-loved fashion.</span><span>© 2026 DRAPE</span></footer>
      </div>
    </main>
  );
}
