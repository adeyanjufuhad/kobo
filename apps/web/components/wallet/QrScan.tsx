"use client";
import { FlashIcon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { DEV_TOOLS } from "./devtools";

declare global {
  interface Window {
    /** Tests and demo builds only (TESTING.md §6): feed a scanned text without a camera. */
    __koboTestScan?: (text: string) => void;
  }
}

/** The Shape Detection API isn't in TypeScript's DOM types yet. */
interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}
interface BarcodeDetectorClass {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<string[]>;
}

type CameraState = "starting" | "on" | "denied" | "none";

const SCAN_EVERY_MS = 125; // 8 reads a second (TASK-05 §5)
const SAME_CODE_MS = 2500;

/** The native QR reader (Android Chrome), or null where it's missing (iPhone, desktop). */
async function nativeDetector(): Promise<BarcodeDetectorLike | null> {
  const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorClass })
    .BarcodeDetector;
  if (!Detector) return null;
  try {
    const formats = await Detector.getSupportedFormats();
    return formats.includes("qr_code") ? new Detector({ formats: ["qr_code"] }) : null;
  } catch {
    return null;
  }
}

/** Wait until the video reports real frame dimensions so ZXing never captures a 0x0 canvas. */
function waitForVideoSize(el: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  if (el.videoWidth > 0 && el.videoHeight > 0) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      el.removeEventListener("loadedmetadata", check);
      el.removeEventListener("loadeddata", check);
      el.removeEventListener("resize", check);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const check = () => {
      if (el.videoWidth > 0 && el.videoHeight > 0) finish();
    };
    el.addEventListener("loadedmetadata", check);
    el.addEventListener("loadeddata", check);
    el.addEventListener("resize", check);
    signal.addEventListener("abort", finish);
    if (signal.aborted) finish();
  });
}

/**
 * Full-width camera that reads QR codes, with a typed fallback that always exists
 * (DESIGN.md §10). Calls onScan for each new code it reads; the page decides what to do.
 * Reads with BarcodeDetector where the phone has it, else zxing; the camera is released
 * when the screen closes or the app goes to the background.
 */
export function QrScan({ onScan, hint }: { onScan: (text: string) => void; hint: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [camera, setCamera] = useState<CameraState>("starting");
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [torch, setTorch] = useState<((on: boolean) => Promise<void>) | null>(null);
  const [torchOn, setTorchOn] = useState(false);

  useEffect(() => {
    onScanRef.current = onScan;
  });

  // `next build` always sets NODE_ENV to production, so the e2e hook follows DEV_TOOLS instead:
  // on in tests and NEXT_PUBLIC_DEMO=1 builds, never on the real site.
  useEffect(() => {
    if (DEV_TOOLS) {
      window.__koboTestScan = (text) => onScanRef.current(text);
      return () => {
        delete window.__koboTestScan;
      };
    }
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!navigator.mediaDevices?.getUserMedia || !el) {
      setCamera("none");
      return;
    }
    let closed = false;
    let run = 0; // bumps on every stop, so a slow start can tell it was cancelled
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopZxing: (() => void) | undefined;
    let abort: AbortController | null = null;
    let last = "";
    let lastAt = 0;

    const read = (raw: string) => {
      const text = raw.trim();
      if (!text) return;
      const now = Date.now();
      if (text === last && now - lastAt < SAME_CODE_MS) return;
      last = text;
      lastAt = now;
      onScanRef.current(text);
    };

    const stop = () => {
      run++;
      abort?.abort();
      abort = null;
      window.clearTimeout(timer);
      stopZxing?.();
      stopZxing = undefined;
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      el.srcObject = null;
      setTorch(null);
      setTorchOn(false);
    };

    const start = async () => {
      const mine = ++run;
      const controller = new AbortController();
      abort = controller;
      setCamera("starting");
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (mine !== run) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        el.srcObject = media;
        await el.play().catch(() => undefined);

        const track = media.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as
          (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        if (track && caps?.torch) {
          setTorch(
            () => (on: boolean) =>
              track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }),
          );
        }
        setCamera("on");

        const detector = await nativeDetector();
        if (mine !== run) return;
        if (detector) {
          const tick = async () => {
            if (mine !== run) return;
            if (el.readyState >= el.HAVE_CURRENT_DATA && el.videoWidth > 0 && el.videoHeight > 0) {
              try {
                const [code] = await detector.detect(el);
                if (code?.rawValue && mine === run) read(code.rawValue);
              } catch {
                // a frame it couldn't read; try the next one
              }
            }
            if (mine === run) timer = window.setTimeout(() => void tick(), SCAN_EVERY_MS);
          };
          void tick();
        } else {
          await waitForVideoSize(el, controller.signal);
          if (mine !== run) return;
          const { BrowserQRCodeReader } = await import("@zxing/browser");
          if (mine !== run) return;
          const reader = new BrowserQRCodeReader(undefined, {
            delayBetweenScanAttempts: SCAN_EVERY_MS,
            delayBetweenScanSuccess: SCAN_EVERY_MS,
          });
          const controls = await reader.decodeFromVideoElement(el, (result) => {
            if (result && mine === run) read(result.getText());
          });
          if (mine !== run) controls.stop();
          else stopZxing = () => controls.stop();
        }
      } catch (err) {
        if (mine !== run) return;
        const name = err instanceof Error ? err.name : "";
        console.warn("[scan] camera didn't start", err);
        setCamera(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "none");
      }
    };

    // Give the camera back when the phone locks or another app opens; take it again on return.
    const onVisibility = () => {
      if (document.hidden) stop();
      else if (!closed && !stream) void start();
    };

    void start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, []);

  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) onScan(text);
    } catch (err) {
      console.warn("[scan] couldn't read the clipboard", err);
      setTyping(true);
    }
  };

  return (
    <div className="w-scan">
      <div className={`w-scan-view ${camera === "on" ? "is-on" : ""}`}>
        <video
          ref={video}
          className="w-scan-video"
          autoPlay
          muted
          playsInline
          aria-label="Camera view"
        />
        {camera === "on" && <span className="w-scan-mask" aria-hidden="true" />}
        {camera === "starting" && <span className="w-scan-msg">Starting the camera…</span>}
        {camera === "denied" && (
          <span className="w-scan-msg">
            Kobo needs your camera to scan. Allow it in your browser settings.
          </span>
        )}
        {camera === "none" && (
          <span className="w-scan-msg">The camera isn&apos;t available here.</span>
        )}
        {torch && (
          <button
            type="button"
            className="w-scan-torch"
            aria-pressed={torchOn}
            aria-label={torchOn ? "Turn the light off" : "Turn the light on"}
            onClick={() => {
              void torch(!torchOn)
                .then(() => setTorchOn(!torchOn))
                .catch((err) => console.warn("[scan] couldn't toggle light", err));
            }}
          >
            <Icon icon={FlashIcon} size={22} />
          </button>
        )}
      </div>
      <p className="w-line">{hint}</p>

      {typing ? (
        <form
          className="w-type"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim()) onScan(typed.trim());
          }}
        >
          <label className="w-field">
            <span className="w-field-label">Code</span>
            <textarea
              className="w-input w-input--code"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              rows={3}
              autoFocus
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
            />
          </label>
          <button type="submit" className="ui-btn ui-btn--secondary">
            Use this code
          </button>
        </form>
      ) : (
        <button type="button" className="ui-btn ui-btn--quiet" onClick={() => setTyping(true)}>
          Type the code instead
        </button>
      )}
      {DEV_TOOLS && (
        <button type="button" className="ui-btn ui-btn--quiet" onClick={() => void paste()}>
          Paste code
        </button>
      )}
    </div>
  );
}
