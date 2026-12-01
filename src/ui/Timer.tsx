import { useEffect, useRef, useState } from 'react';
import { elapsedTimer } from '../app/utilities';
import type { GameTimer } from '../domain/types';
import { usePrefs } from './preferences';

let audioContext: AudioContext | null = null;
/** Called only from a user gesture. No audio download or speech service. */
export function enableLocalAudio() {
  try {
    audioContext ??= new AudioContext();
    void audioContext.resume();
  } catch {
    /* A visual timer is always available. */
  }
}
export function playLocalTone(volume: number) {
  if (!audioContext || audioContext.state !== 'running') return;
  const oscillator = audioContext.createOscillator(),
    gain = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(740, audioContext.currentTime);
  gain.gain.setValueAtTime(0, audioContext.currentTime);
  gain.gain.linearRampToValueAtTime(Math.max(0, Math.min(volume, 1)) * 0.22, audioContext.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.6);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.65);
  oscillator.onended = () => {
    oscillator.disconnect();
    gain.disconnect();
  };
}
export function Timer({
  timer,
  large = false,
  audible = false,
}: {
  timer: GameTimer;
  large?: boolean;
  audible?: boolean;
}) {
  const { prefs, t, n } = usePrefs();
  const [now, setNow] = useState(Date.now),
    sounded = useRef<string | null>(null);
  useEffect(() => {
    setNow(Date.now());
    if (!timer.running) return;
    const handle = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(handle);
  }, [timer.running, timer.deadline]);
  const ms = elapsedTimer(timer, now),
    seconds = Math.ceil(ms / 1000),
    finished = timer.durationMs > 0 && ms === 0;
  useEffect(() => {
    if (
      audible &&
      prefs.sound &&
      finished &&
      timer.running &&
      timer.deadline &&
      sounded.current !== timer.deadline
    ) {
      sounded.current = timer.deadline;
      playLocalTone(prefs.volume);
    }
  }, [finished, timer.running, timer.deadline, prefs.sound, prefs.volume, audible]);
  const text = `${n(Math.floor(seconds / 60)).padStart(2, prefs.digits === 'fa' ? '۰' : '0')}:${n(seconds % 60).padStart(2, prefs.digits === 'fa' ? '۰' : '0')}`;
  return (
    <div className={`timer ${large ? 'timer-large' : ''} ${finished ? 'timer-ended' : ''}`}>
      <span dir="ltr" role="timer" aria-label={`${t('زمان باقی‌مانده', 'Time remaining')}: ${text}`}>
        {text}
      </span>
      <small aria-live="polite">
        {finished
          ? t('زمان تمام شد', 'Time is up')
          : timer.running
            ? t('در حال شمارش', 'Running')
            : t('آماده / متوقف', 'Ready / paused')}
      </small>
    </div>
  );
}
