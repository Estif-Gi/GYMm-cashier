import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { parseInvitation, type Invitation, type InvitationRole } from "./invitation";

export function InvitationScanner({ role, onScan }: { role: InvitationRole; onScan: (invitation: Invitation) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const controls = useRef<IScannerControls | null>(null);
  const generation = useRef(0);
  const callback = useRef(onScan);
  callback.current = onScan;
  const [active, setActive] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  function stop() {
    generation.current++;
    controls.current?.stop();
    controls.current = null;
    const stream = video.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach(track => track.stop());
    if (video.current) video.current.srcObject = null;
    setActive(false);
    setReading(false);
  }
  useEffect(() => {
    const hidden = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", hidden);
    return () => { stop(); document.removeEventListener("visibilitychange", hidden); };
  }, []);
  function accept(value: string) {
    try {
      const invitation = parseInvitation(value, role, window.location.origin);
      stop(); setError(""); callback.current(invitation);
    } catch (e) { setError((e as Error).message); }
  }
  async function start() {
    stop(); setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera access requires HTTPS and a supported browser. You can also choose a QR image."); return;
    }
    const run = generation.current;
    setActive(true);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      if (run !== generation.current || !video.current) return;
      const control = await new BrowserQRCodeReader().decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false }, video.current,
        result => { if (result && run === generation.current) accept(result.getText()); });
      if (run !== generation.current) control.stop(); else controls.current = control;
    } catch (e) {
      if (run !== generation.current) return;
      stop();
      setError((e as Error).name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access or choose a QR image."
        : "Could not start the camera. Close other camera apps and try again, or choose a QR image.");
    }
  }
  async function readImage(file?: File) {
    if (!file) return;
    stop(); setError("");
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
      setError("Choose a QR image smaller than 10 MB."); return;
    }
    const run = generation.current;
    const url = URL.createObjectURL(file);
    setReading(true);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      if (run !== generation.current) return;
      const result = await new BrowserQRCodeReader().decodeFromImageUrl(url);
      if (run === generation.current) accept(result.getText());
    } catch {
      if (run === generation.current) setError("No readable QR code found. Choose a clear invitation image.");
    } finally { URL.revokeObjectURL(url); if (run === generation.current) setReading(false); }
  }
  return <section aria-label="Invitation QR scanner" style={{display:"grid",gap:12}}>
    <p>Scan the invitation from your gym, or choose its QR image from your phone.</p>
    <video ref={video} muted playsInline aria-label="Invitation scanner camera" style={{display:active?"block":"none",width:"100%",maxHeight:300,borderRadius:12,background:"#111"}}/>
    <button type="button" className="button" disabled={reading} onClick={() => active ? stop() : void start()}>{active?"Stop camera":"Scan invitation QR"}</button>
    <label>Choose QR image<input type="file" accept="image/*" disabled={reading} onChange={e => {void readImage(e.target.files?.[0]);e.target.value="";}}/></label>
    {reading && <p role="status">Reading QR image…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
