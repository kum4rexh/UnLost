"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { messageOf, toCanvas } from "../lib/client";
import { Icon } from "./Icons";

const MAX_DIM = 960;

/**
 * Picks a photo (with an optional direct live camera button alongside gallery upload)
 * and lets the reporter paint over names, roll numbers or faces before it leaves the device.
 */
export function PhotoField({ label, hint, required, showDirectCamera = false, onChange }: {
  label: string;
  hint?: string;
  required?: boolean;
  showDirectCamera?: boolean;
  onChange: (dataUrl: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const original = useRef<HTMLCanvasElement | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const [has, setHas] = useState(false);
  const [covered, setCovered] = useState(false);
  const [camOpen, setCamOpen] = useState(false);
  const [camBusy, setCamBusy] = useState(false);
  const [error, setError] = useState("");

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamOpen(false);
    setCamBusy(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const draw = () => {
    const c = canvas.current;
    const o = original.current;
    if (!c || !o) return;
    c.width = o.width;
    c.height = o.height;
    c.getContext("2d")!.drawImage(o, 0, 0);
    setCovered(false);
    onChange(c.toDataURL("image/jpeg", 0.8));
  };

  const openCamera = async () => {
    setError("");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      fallbackInputRef.current?.click();
      return;
    }
    setCamBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setCamOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current && streamRef.current === stream) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => null);
        }
      });
    } catch (err) {
      const name = (err as { name?: string })?.name ?? "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError("Camera permission denied. Allow camera access or choose a photo from your gallery.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setError("No camera found on this device. You can choose a photo from your gallery instead.");
      } else {
        setError("Could not start the camera. Close other apps using it or choose from your gallery.");
      }
    } finally {
      setCamBusy(false);
    }
  };

  const snapPhoto = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) {
      setError("Camera is still starting. Try again in a moment.");
      return;
    }
    const scale = Math.min(1, MAX_DIM / Math.max(v.videoWidth, v.videoHeight));
    const off = document.createElement("canvas");
    off.width = Math.max(1, Math.round(v.videoWidth * scale));
    off.height = Math.max(1, Math.round(v.videoHeight * scale));
    off.getContext("2d")!.drawImage(v, 0, 0, off.width, off.height);
    original.current = off;
    stopCamera();
    setHas(true);
    draw();
  };

  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * e.currentTarget.width,
      y: ((e.clientY - r.top) / r.height) * e.currentTarget.height,
    };
  };

  const paint = (to: { x: number; y: number }) => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g || !last.current) return;
    g.strokeStyle = "#071419";
    g.lineCap = "round";
    g.lineWidth = Math.max(c.width, c.height) * 0.055;
    g.beginPath();
    g.moveTo(last.current.x, last.current.y);
    g.lineTo(to.x + 0.01, to.y);
    g.stroke();
    last.current = to;
  };

  const stop = () => {
    if (!last.current || !canvas.current) return;
    last.current = null;
    setCovered(true);
    onChange(canvas.current.toDataURL("image/jpeg", 0.8));
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    stopCamera();
    try {
      original.current = await toCanvas(file);
      setHas(true);
      draw();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  return (
    <div className="photo-field">
      {showDirectCamera ? (
        <>
          {!camOpen && (
            <div className={`photo-choice ${has ? "has" : ""}`}>
              <button
                type="button"
                className={`drop drop-btn ${has ? "has" : ""}`}
                disabled={camBusy}
                onClick={() => void openCamera()}
              >
                <Icon name="camera" />
                <span>{camBusy ? "Opening camera…" : has ? "Retake photo" : "Use camera"}</span>
              </button>
              <label className={`drop ${has ? "has" : ""}`}>
                <Icon name="grid" />
                <span>{has ? "Choose another" : "From gallery"}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFile}
                />
              </label>
            </div>
          )}
          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            tabIndex={-1}
            aria-hidden="true"
            onChange={handleFile}
          />
          {camOpen && (
            <div className="photo-camera">
              <video ref={videoRef} playsInline muted autoPlay aria-label="Live camera preview" />
              <div className="photo-camera-bar">
                <button type="button" className="pill spark small" onClick={snapPhoto}>
                  Capture photo
                </button>
                <button type="button" className="pill ghost small" onClick={stopCamera}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <label className={`drop ${has ? "has" : ""}`}>
          <Icon name="camera" />
          <span>{has ? "Change photo" : label}</span>
          <input
            type="file"
            accept="image/*"
            required={required && !has}
            onChange={handleFile}
          />
        </label>
      )}
      {!has && !camOpen && hint && <p className="hint">{hint}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div hidden={!has || camOpen}>
        <canvas
          ref={canvas}
          aria-label="Your photo. Drag over anything private to cover it."
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            last.current = at(e);
            paint(last.current);
          }}
          onPointerMove={(e) => last.current && paint(at(e))}
          onPointerUp={stop}
          onPointerCancel={stop}
        />
        <div className="photo-tools">
          <span>Drag over names, faces or numbers to cover them.</span>
          {covered && <button type="button" className="link" onClick={draw}>Undo covering</button>}
        </div>
      </div>
    </div>
  );
}
