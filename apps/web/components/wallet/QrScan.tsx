"use client";
import { FlashIcon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { DEV_TOOLS } from "./devtools";

declare global {
  interface Window {
    /** e2e only (TESTING.md §6): feed a scanned text without a camera. */
    __koboTestScan?: (text: string) => void;
  }
}

type CameraState = "starting" | "on" | "denied" | "none";

/**
 * Full-width camera that reads QR codes, with a typed fallback that always exists
 * (DESIGN.md §10). Calls onScan for each new code it reads; the page decides what to do.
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

  useEffect(() => {
    if (process.env.NODE_ENV === "test") {
      window.__koboTestScan = (text) => onScanRef.current(text);
      return () => {
        delete window.__koboTestScan;
      };
    }
  }, []);

  useEffect(() => {
    let stopped = false;
    let stop: (() => void) | undefined;
    let last = "";
    let lastAt = 0;

    if (!navigator.mediaDevices?.getUserMedia || !video.current) {
      setCamera("none");
      return;
    }
    void (async () => {
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: "environment" } },
          video.current!,
          (result) => {
            if (!result) return;
            const text = result.getText();
            const now = Date.now();
            if (text === last && now - lastAt < 2500) return;
            last = text;
            lastAt = now;
            onScanRef.current(text);
          },
        );
        if (stopped) return controls.stop();
        stop = () => controls.stop();
        if (controls.switchTorch) setTorch(() => controls.switchTorch!);
        setCamera("on");
      } catch (err) {
        if (stopped) return;
        const name = err instanceof Error ? err.name : "";
        console.warn("[scan] camera didn't start", err);
        setCamera(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "none");
      }
    })();
    return () => {
      stopped = true;
      stop?.();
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
        <video ref={video} className="w-scan-video" muted playsInline aria-label="Camera view" />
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
              void torch(!torchOn).then(() => setTorchOn(!torchOn));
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
