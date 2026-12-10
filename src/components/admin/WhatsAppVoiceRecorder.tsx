'use client';
import { useEffect, useRef, useState } from 'react';
import { Mic, Square, X } from 'lucide-react';

export default function WhatsAppVoiceRecorder({ disabled, onFile, onError }: { disabled: boolean; onFile: (file: File) => void; onError: (message: string) => void }) {
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const cancelled = useRef(false);
  const mounted = useRef(true);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancelled.current = true; if (recorder.current?.state === 'recording') recorder.current.stop(); stream.current?.getTracks().forEach(track => track.stop()); };
  }, []);
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);
  const stop = (discard = false) => {
    cancelled.current = discard;
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };
  async function start() {
    if (disabled || starting || recording) return;
    setStarting(true); setSeconds(0); cancelled.current = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('unsupported');
      const mime = ['audio/mp4', 'audio/ogg;codecs=opus', 'audio/aac'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mime) { onError('הדפדפן אינו מקליט בפורמט הנתמך בוואטסאפ. ניתן לצרף קובץ שמע קיים.'); return; }
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { input.getTracks().forEach(track => track.stop()); return; }
      stream.current = input;
      const capture = new MediaRecorder(input, { mimeType: mime, audioBitsPerSecond: 64000 });
      recorder.current = capture;
      const chunks: Blob[] = [];
      capture.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      capture.onstop = () => {
        input.getTracks().forEach(track => track.stop()); stream.current = null; recorder.current = null;
        if (!mounted.current) return;
        setRecording(false);
        if (!cancelled.current && chunks.length) {
          const type = capture.mimeType.split(';')[0] || mime.split(';')[0];
          const ext = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'aac';
          onFile(new File(chunks, 'voice-message.' + ext, { type }));
        }
      };
      capture.onerror = () => { stop(true); onError('ההקלטה נכשלה. נסו שוב.'); };
      capture.start(1000); setRecording(true);
    } catch { stream.current?.getTracks().forEach(track => track.stop()); onError('לא ניתן להקליט. בדקו את הרשאת המיקרופון או צרפו קובץ שמע.'); }
    finally { if (mounted.current) setStarting(false); }
  }
  if (recording) return <div className="flex flex-1 items-center gap-3 rounded-2xl bg-[#edf5f1] px-3 py-2"><button type="button" onClick={() => stop(true)} aria-label="בטל הקלטה" className="grid size-10 place-items-center rounded-full text-red-700"><X className="size-5" /></button><span className="text-red-600 animate-pulse">●</span><span className="tabular-nums flex-1 text-sm font-semibold" dir="ltr">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span><button type="button" onClick={() => stop()} aria-label="סיים הקלטה" className="grid size-10 place-items-center rounded-full bg-[#2D5F5F] text-white"><Square className="size-4 fill-current" /></button></div>;
  return <button type="button" onClick={start} disabled={disabled || starting} aria-label="הקלט הודעה קולית" className="grid size-11 shrink-0 place-items-center rounded-full text-[#2D5F5F] hover:bg-[#e6f0ec] disabled:opacity-40"><Mic className="size-5" /></button>;
}
