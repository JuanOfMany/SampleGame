// src/audio.js — Web Audio synthesis. No sound files: every effect is built
// from oscillators and gain envelopes at runtime. The AudioContext is created
// lazily on first use (browsers require a user gesture before audio can
// start), and the mute flag is persisted to localStorage under
// "chronocube_muted" with all storage access wrapped in try/catch.
(function () {
  "use strict";

  const MUTE_KEY = "chronocube_muted";

  let ctx = null;          // AudioContext, created on first sound
  let muted = false;       // in-memory mirror of the persisted flag
  let storageLoaded = false;

  // ---- Persistence (AGENTS.md: wrap all localStorage access in try/catch) ----

  function loadMuted() {
    if (storageLoaded) return muted;
    storageLoaded = true;
    try {
      if (typeof localStorage !== "undefined" && localStorage.getItem) {
        muted = localStorage.getItem(MUTE_KEY) === "1";
      }
    } catch (err) {
      // Storage unavailable (private mode, file:// restrictions): stay unmuted.
    }
    return muted;
  }

  function saveMuted() {
    try {
      if (typeof localStorage !== "undefined" && localStorage.setItem) {
        localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
      }
    } catch (err) {
      // Storage unavailable: the in-memory flag still works for this session.
    }
  }

  // ---- AudioContext lifecycle ----

  function getCtx() {
    if (ctx) return ctx;
    const Ctor =
      (typeof window !== "undefined" &&
        (window.AudioContext || window.webkitAudioContext)) ||
      (typeof AudioContext !== "undefined" && AudioContext) ||
      null;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch (err) {
      ctx = null;
    }
    return ctx;
  }

  // Resume a suspended context (autoplay policies) without blocking.
  function resumeCtx() {
    if (ctx && ctx.state === "suspended" && typeof ctx.resume === "function") {
      try {
        ctx.resume();
      } catch (err) {
        // Ignored: the next user gesture will resume it.
      }
    }
  }

  // iOS/Safari keep the AudioContext suspended until a direct user gesture.
  // unlock() is called from pointerdown/keydown/click handlers: it creates
  // the context (unless the game is muted) and resumes it if suspended.
  function unlock() {
    if (loadMuted()) return;
    const ac = getCtx();
    if (ac) resumeCtx();
  }

  // ---- Sound primitives ----

  // One short enveloped tone. `opts` = { type, freq, gain, attack, decay,
  // at } where `at` is an optional start offset in seconds from now.
  function tone(opts) {
    if (muted) return;
    const ac = getCtx();
    if (!ac) return;
    resumeCtx();
    const t0 = ac.currentTime + (opts.at || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = opts.type || "sine";
    osc.frequency.setValueAtTime(opts.freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(opts.gain, t0 + (opts.attack || 0.005));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (opts.attack || 0.005) + (opts.decay || 0.1));
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + (opts.attack || 0.005) + (opts.decay || 0.1) + 0.05);
  }

  // A plastic "click": a high square blip with a fast decay, plus a lower
  // thump so a turn feels physical rather than beepy.
  function playTurn() {
    tone({ type: "square", freq: 1800, gain: 0.06, attack: 0.002, decay: 0.045 });
    tone({ type: "triangle", freq: 220, gain: 0.08, attack: 0.002, decay: 0.06 });
  }

  // A cascade of clicks for the scramble animation: one per queued move,
  // spaced ~90ms apart so the sound trails the slice animation.
  function playScramble(count) {
    const n = count || 20;
    for (let i = 0; i < n; i++) {
      tone({
        type: "square",
        freq: 1400 + (i % 4) * 200,
        gain: 0.045,
        attack: 0.002,
        decay: 0.04,
        at: i * 0.09,
      });
    }
  }

  // Victory chord on solve: a rising major triad (C-E-G-C) with soft pads.
  function playSolve() {
    const notes = [261.63, 329.63, 392.0, 523.25];
    for (let i = 0; i < notes.length; i++) {
      tone({
        type: "sine",
        freq: notes[i],
        gain: 0.09,
        attack: 0.02,
        decay: 0.5,
        at: i * 0.12,
      });
      tone({
        type: "triangle",
        freq: notes[i] * 2,
        gain: 0.03,
        attack: 0.02,
        decay: 0.4,
        at: i * 0.12,
      });
    }
  }

  const audio = {
    // Optional injection point for tests: pass a window-like object.
    init(win) {
      // Nothing to do eagerly; the context is created lazily on first sound.
      // Kept for API symmetry and future wiring.
      void win;
      loadMuted();
    },
    playTurn,
    playScramble,
    playSolve,
    unlock,
    setMuted(value) {
      muted = !!value;
      saveMuted();
    },
    isMuted() {
      return loadMuted();
    },
  };

  if (typeof window !== "undefined") {
    window.CubeApp = window.CubeApp || {};
    window.CubeApp.audio = audio;
  }
  if (typeof module !== "undefined") module.exports = audio;
}());