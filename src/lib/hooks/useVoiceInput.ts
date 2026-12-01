'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

// Browser speech input is optional; typing remains available on every device.
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type VoiceWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const subscribe = () => () => {};
const supportsVoice = () => {
  const browser = window as VoiceWindow;
  return !!(browser.SpeechRecognition || browser.webkitSpeechRecognition);
};

export function useVoiceInput(onText: (text: string) => void, active = true) {
  const supported = useSyncExternalStore(subscribe, supportsVoice, () => false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const recognition = useRef<Recognition | null>(null);
  const callback = useRef(onText);
  useEffect(() => { callback.current = onText; }, [onText]);
  useEffect(() => { if (!active) recognition.current?.abort(); }, [active]);
  useEffect(() => {
    return () => {
      if (recognition.current) {
        recognition.current.onresult = null;
        recognition.current.onerror = null;
        recognition.current.onend = null;
        recognition.current.abort();
      }
    };
  }, []);

  function toggle() {
    if (listening) { recognition.current?.stop(); return; }
    const browser = window as VoiceWindow;
    const Constructor = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Constructor) return;
    const input = new Constructor();
    input.lang = 'en-NG';
    input.continuous = false;
    input.interimResults = false;
    input.onresult = (event) => callback.current(event.results[0][0].transcript);
    input.onerror = (event) => {
      setListening(false);
      if (event.error === 'aborted') return;
      setError(event.error === 'not-allowed' ? 'Microphone access is off. You can type your message below.' : 'I could not hear that. Try again, or type below.');
    };
    input.onend = () => setListening(false);
    recognition.current = input;
    setError('');
    try { input.start(); setListening(true); }
    catch { setError('Voice is unavailable right now. You can type below.'); }
  }

  return { supported, listening, error, toggle };
}
