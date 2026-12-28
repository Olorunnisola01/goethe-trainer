import { useEffect, useRef, useState } from 'react';

/* Records the learner's answers. They stay in the memory of the page: nothing
   is sent anywhere, and they are gone when the page is closed. */

export function useRecorder() {
  const [on, setOn] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
  const [takes, setTakes] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const urls = useRef<string[]>([]);
  const gone = useRef(false);

  useEffect(() => {
    if (!on) return;
    const from = Date.now();
    const id = setInterval(() => setSecs(Math.floor((Date.now() - from) / 1000)), 250);
    return () => clearInterval(id);
  }, [on]);

  const stop = () => { if (rec.current?.state === 'recording') rec.current.stop(); };
  useEffect(() => {
    gone.current = false;
    const made = urls.current;
    return () => { gone.current = true; stop(); made.forEach(u => URL.revokeObjectURL(u)); };
  }, []);

  const start = async (id: string) => {
    stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (gone.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const r = new MediaRecorder(stream);
      const parts: Blob[] = [];
      r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        if (gone.current) return;
        const url = URL.createObjectURL(new Blob(parts, { type: r.mimeType }));
        urls.current.push(url);
        setTakes(all => ({ ...all, [id]: url }));
        setOn(v => (v === id ? null : v));
      };
      rec.current = r;
      r.start();
      setFailed(false); setSecs(0); setOn(id);
    } catch {
      setFailed(true); setOn(null);
    }
  };

  return { on, secs, takes, failed, start, stop, clear: () => setTakes({}) };
}
export type Recorder = ReturnType<typeof useRecorder>;
