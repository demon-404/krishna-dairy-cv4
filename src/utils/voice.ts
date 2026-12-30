import { normalizeGujaratiVoiceText } from './gujarati';

interface SpeechResultEvent {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [alt: number]: { transcript: string };
    };
  };
}

interface SpeechErrorEvent {
  error?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function startGujaratiVoice(callbacks: {
  onInterim?: (text: string) => void;
  onFinal: (text: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}): (() => void) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!SR) {
    callbacks.onError?.('વોઈસ માટે Chrome અથવા Edge વાપરો.');
    return null;
  }

  const rec = new SR();
  rec.lang = 'gu-IN';
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 3;

  rec.onresult = (event) => {
    let finalText = '';
    let interimText = '';
    for (let i = 0; i < event.results.length; i++) {
      const res = event.results[i];
      const txt = res[0]?.transcript ?? '';
      if (res.isFinal) finalText += `${txt} `;
      else interimText += txt;
    }
    const combined = normalizeGujaratiVoiceText(`${finalText}${interimText}`);
    callbacks.onInterim?.(combined);
    const last = event.results[event.results.length - 1];
    if (last?.isFinal && combined) {
      callbacks.onFinal(combined);
    }
  };

  rec.onerror = (ev) => {
    const code = ev.error ?? '';
    if (code === 'not-allowed') callbacks.onError?.('માઇક પરવાનગી બંધ છે.');
    else if (code === 'no-speech') callbacks.onError?.('અવાજ સંભળાયો નથી.');
    else callbacks.onError?.('માઇક ભૂલ — ફરી પ્રયત્ન કરો.');
  };

  rec.onend = () => callbacks.onEnd?.();

  try {
    rec.start();
  } catch {
    callbacks.onError?.('માઇક શરૂ થઈ શક્યું નથી.');
    return null;
  }

  return () => {
    try { rec.stop(); } catch { /* noop */ }
  };
}
