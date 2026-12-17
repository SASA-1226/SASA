import { Muxer, ArrayBufferTarget } from 'webm-muxer';

export interface FreeVideoScene {
  title: string;
  bgTop: string;
  bgBottom: string;
  accentColor: string;
  secondaryColor: string;
  motionStyle:
    | 'orbit'
    | 'waves'
    | 'stars'
    | 'geometric'
    | 'rain'
    | 'aurora'
    | string;
  audioMood?: 'cinematic' | 'calm' | 'energetic' | 'dramatic' | 'ambient' | string;
  narrationScript?: string;
  shotPrompts?: string[];
  particlesCount: number;
  captions: string[];
  suggestions?: string[];
}

export interface FreeMusicComposition {
  tempoBpm: number;
  waveform: 'sine' | 'triangle' | 'sawtooth' | string;
  lyrics: string;
  notes: Array<{
    freq: number;
    startBeat: number;
    durationBeats: number;
    gain: number;
  }>;
}

export async function svgDataUrlToPngDataUrl(
  svgDataUrl: string,
  width = 1024,
  height = 1024
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Failed to load SVG image'));
    img.src = svgDataUrl;
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

interface Particle {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawKenBurnsImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  localProgress: number,
  shotIdx: number,
  t: number,
  alpha: number
) {
  const clamped = Math.max(0, Math.min(1, localProgress));
  const mode = shotIdx % 3;
  let zoom = 1.06;
  let panX = 0;
  let panY = 0;

  if (mode === 0) {
    // Slow dramatic push-in
    zoom = 1.04 + clamped * 0.14;
    panX = -14 + clamped * 28;
    panY = Math.sin(t * 0.45) * 6;
  } else if (mode === 1) {
    // Cinematic horizontal pan
    zoom = 1.12 + Math.sin(clamped * Math.PI) * 0.04;
    panX = -32 + clamped * 64;
    panY = 10 - clamped * 20;
  } else {
    // Grand pull-back reveal
    zoom = 1.18 - clamped * 0.13;
    panX = 16 - clamped * 32;
    panY = 16 - clamped * 24;
  }

  const imgAspect = img.width / (img.height || 1);
  const canvasAspect = width / height;

  let drawW = width * zoom;
  let drawH = height * zoom;
  if (imgAspect > canvasAspect) {
    drawH = height * zoom;
    drawW = drawH * imgAspect;
  } else {
    drawW = width * zoom;
    drawH = drawW / imgAspect;
  }
  const offsetX = (width - drawW) / 2 + panX;
  const offsetY = (height - drawH) / 2 + panY;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

function drawSceneFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  aspectRatio: '16:9' | '9:16',
  scene: FreeVideoScene,
  loadedImages: HTMLImageElement[],
  particles: Particle[],
  progress: number,
  t: number
) {
  // 1. Dynamic gradient background
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, scene.bgTop || '#0b1120');
  grad.addColorStop(1, scene.bgBottom || '#1e3a8a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle rhythmic ambient glow
  const accent = scene.accentColor || '#38bdf8';
  const secondary = scene.secondaryColor || '#f59e0b';
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
  const glow = ctx.createRadialGradient(
    width * (0.5 + Math.sin(t * 0.35) * 0.14),
    height * (0.4 + Math.cos(t * 0.28) * 0.05),
    width * 0.04,
    width * 0.5,
    height * 0.45,
    width * (0.58 + pulse * 0.08)
  );
  glow.addColorStop(0, `${accent}30`);
  glow.addColorStop(0.55, `${secondary}14`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // 2. Multi-Shot AI Keyframes / Reference Images with Smooth Crossfade & Ken Burns Choreography
  let activeShotIndex = 0;
  const totalShots = loadedImages.length;
  if (totalShots > 0) {
    const rawSlide = progress * totalShots;
    const slideIndex = Math.min(totalShots - 1, Math.floor(rawSlide));
    activeShotIndex = slideIndex;
    const localProgress = rawSlide - slideIndex;
    const crossfadeStart = 0.82;

    if (localProgress > crossfadeStart && slideIndex + 1 < totalShots) {
      const blend = (localProgress - crossfadeStart) / (1 - crossfadeStart);
      drawKenBurnsImage(
        ctx,
        loadedImages[slideIndex],
        width,
        height,
        localProgress,
        slideIndex,
        t,
        0.92 * (1 - blend)
      );
      drawKenBurnsImage(
        ctx,
        loadedImages[slideIndex + 1],
        width,
        height,
        0,
        slideIndex + 1,
        t,
        0.92 * blend
      );
    } else {
      drawKenBurnsImage(
        ctx,
        loadedImages[slideIndex],
        width,
        height,
        localProgress,
        slideIndex,
        t,
        0.92
      );
    }

    // Subtle diagonal volumetric light sweep
    ctx.save();
    const flareX = width * ((progress * 1.4) % 1.2 - 0.1);
    const flare = ctx.createLinearGradient(flareX - 180, 0, flareX + 180, height);
    flare.addColorStop(0, 'transparent');
    flare.addColorStop(0.5, `${accent}14`);
    flare.addColorStop(1, 'transparent');
    ctx.fillStyle = flare;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Cinematic top & bottom scrim for readable titles/captions
    const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.22);
    topScrim.addColorStop(0, 'rgba(0,0,0,0.48)');
    topScrim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, height * 0.22);

    const scrim = ctx.createLinearGradient(0, height * 0.48, 0, height);
    scrim.addColorStop(0, 'rgba(0,0,0,0)');
    scrim.addColorStop(1, 'rgba(0,0,0,0.84)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  }

  // 3. Procedural Motion Layers & Atmospheric Particles
  ctx.save();
  const overlayAlphaScale = totalShots > 0 ? 0.55 : 1;
  if (scene.motionStyle === 'waves' || scene.motionStyle === 'aurora') {
    const layerCount = scene.motionStyle === 'aurora' ? 5 : 4;
    for (let w = 0; w < layerCount; w++) {
      ctx.beginPath();
      ctx.strokeStyle = w % 2 === 0 ? accent : secondary;
      ctx.globalAlpha =
        (scene.motionStyle === 'aurora' ? 0.18 + w * 0.05 : 0.25 + w * 0.08) *
        overlayAlphaScale;
      ctx.lineWidth = scene.motionStyle === 'aurora' ? 18 - w * 2 : 3;
      for (let x = 0; x <= width; x += 24) {
        const y =
          height * (0.34 + w * 0.08) +
          Math.sin(x * 0.007 + t * (1.1 + w * 0.25) + w * 0.9) * (30 + w * 9);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (
    totalShots === 0 &&
    (scene.motionStyle === 'orbit' || scene.motionStyle === 'geometric')
  ) {
    const cx = width / 2;
    const cy = height * 0.42;
    for (let r = 1; r <= 4; r++) {
      ctx.beginPath();
      ctx.strokeStyle = r % 2 === 0 ? secondary : accent;
      ctx.globalAlpha = 0.26;
      ctx.lineWidth = 2;
      ctx.arc(cx, cy, 68 * r + Math.sin(t + r) * 8, 0, Math.PI * 2);
      ctx.stroke();

      const angle = t * (0.7 / r) + r * 1.4;
      const ox = cx + Math.cos(angle) * (68 * r);
      const oy = cy + Math.sin(angle) * (68 * r);
      ctx.beginPath();
      ctx.fillStyle = r % 2 === 0 ? secondary : accent;
      ctx.globalAlpha = 0.88;
      ctx.arc(ox, oy, 7 + r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  particles.forEach((p, idx) => {
    ctx.beginPath();
    ctx.fillStyle = idx % 3 === 0 ? secondary : accent;
    ctx.globalAlpha =
      (0.32 + 0.45 * Math.abs(Math.sin(t * 1.5 + p.phase))) * overlayAlphaScale;
    let px = p.x * width;
    let py = p.y * height;

    if (scene.motionStyle === 'rain') {
      py = ((p.y + t * p.speed * 1.6) % 1) * height;
      ctx.fillRect(px, py, 2, 16);
    } else {
      px = ((p.x + Math.sin(t * 0.4 + p.phase) * 0.03 + 1) % 1) * width;
      py = ((p.y - t * p.speed * 0.12 + 1) % 1) * height;
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.restore();

  // Subtle cinematic edge vignette
  const vig = ctx.createRadialGradient(
    width / 2,
    height / 2,
    width * 0.28,
    width / 2,
    height / 2,
    width * 0.78
  );
  vig.addColorStop(0, 'transparent');
  vig.addColorStop(1, 'rgba(0,0,0,0.36)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // Subtle top-right shot indicator when multi-shot keyframes exist
  if (totalShots > 1) {
    ctx.save();
    ctx.globalAlpha = 0.76;
    ctx.fillStyle = 'rgba(7, 11, 20, 0.55)';
    const badgeW = 96;
    const badgeH = 28;
    const badgeX = width - badgeW - 24;
    const badgeY = 20;
    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 8);
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 13px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `لقطة ${activeShotIndex + 1} / ${totalShots}`,
      badgeX + badgeW / 2,
      badgeY + 19
    );
    ctx.restore();
  }

  // 4. Title, Audio-Reactive Spectrum Pulse & Smooth Cross-Fading Arabic Captions
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${aspectRatio === '9:16' ? 32 : 38}px Cairo, sans-serif`;
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 12;
  ctx.fillText(scene.title || 'صاصا', width / 2, height * 0.71, width - 80);

  // Sleek audio-reactive equalizer pulse bar synced to audioMood tempo
  const beatSpeed =
    scene.audioMood === 'energetic'
      ? 7.5
      : scene.audioMood === 'dramatic'
        ? 5.2
        : scene.audioMood === 'calm' || scene.audioMood === 'ambient'
          ? 2.8
          : 4.2;
  const barCount = 18;
  const barW = 4;
  const barGap = 5;
  const eqTotalW = barCount * barW + (barCount - 1) * barGap;
  const eqStartX = (width - eqTotalW) / 2;
  const eqBaseY = height * 0.768;
  ctx.shadowBlur = 0;
  for (let b = 0; b < barCount; b++) {
    const wave =
      0.35 +
      0.65 *
        Math.abs(
          Math.sin(t * beatSpeed + b * 0.55) *
            Math.cos(t * (beatSpeed * 0.45) - b * 0.28)
        );
    const barH = 4 + wave * 14;
    ctx.globalAlpha = 0.55 + wave * 0.35;
    ctx.fillStyle = b % 3 === 0 ? secondary : accent;
    drawRoundedRect(
      ctx,
      eqStartX + b * (barW + barGap),
      eqBaseY - barH / 2,
      barW,
      barH,
      2
    );
    ctx.fill();
  }

  const captions = Array.isArray(scene.captions) ? scene.captions : [];
  if (captions.length > 0) {
    const rawIdx = progress * captions.length;
    const capIndex = Math.min(captions.length - 1, Math.floor(rawIdx));
    const localCapFrac = rawIdx - capIndex;
    const fadeAlpha =
      localCapFrac < 0.15
        ? localCapFrac / 0.15
        : localCapFrac > 0.85 && capIndex < captions.length - 1
          ? (1 - localCapFrac) / 0.15
          : 1;
    const alpha = Math.max(0, Math.min(1, fadeAlpha));
    const captionText = captions[capIndex] || '';

    if (captionText) {
      ctx.globalAlpha = alpha * 0.68;
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#070b14';
      const boxW = Math.min(width - 70, aspectRatio === '9:16' ? width - 64 : 880);
      const boxH = aspectRatio === '9:16' ? 54 : 52;
      drawRoundedRect(ctx, (width - boxW) / 2, height * 0.812, boxW, boxH, 14);
      ctx.fill();

      ctx.globalAlpha = alpha;
      ctx.font = `500 ${aspectRatio === '9:16' ? 20 : 23}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.fillStyle = '#f1f5f9';
      ctx.fillText(captionText, width / 2, height * 0.85, boxW - 32);
    }
  }
  ctx.restore();

  // 5. Subtle 4px progress timeline bar
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, height - 4, width, 4);
  ctx.fillStyle = accent;
  ctx.fillRect(0, height - 4, width * progress, 4);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الفيديو الناتج.'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

const MOOD_SCALES: Record<string, { chords: number[][]; arps: number[]; stepSec: number }> = {
  cinematic: {
    chords: [
      [146.83, 220.0, 261.63, 329.63], // Dm9
      [130.81, 196.0, 246.94, 293.66], // Cmaj7/G
      [116.54, 174.61, 220.0, 293.66], // Bbmaj7
      [110.0, 164.81, 220.0, 261.63], // Am7
    ],
    arps: [293.66, 349.23, 440.0, 523.25, 659.25, 587.33],
    stepSec: 0.48,
  },
  energetic: {
    chords: [
      [164.81, 246.94, 329.63, 392.0], // Em7
      [196.0, 293.66, 392.0, 493.88], // Gmaj7
      [146.83, 220.0, 293.66, 369.99], // Dmaj7
      [130.81, 196.0, 261.63, 329.63], // Cmaj7
    ],
    arps: [329.63, 392.0, 493.88, 587.33, 659.25, 783.99],
    stepSec: 0.3,
  },
  dramatic: {
    chords: [
      [110.0, 164.81, 220.0, 261.63], // Am
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [146.83, 220.0, 261.63, 349.23], // Dm7
      [164.81, 246.94, 311.13, 392.0], // E7/B
    ],
    arps: [220.0, 261.63, 329.63, 440.0, 523.25, 415.3],
    stepSec: 0.4,
  },
  calm: {
    chords: [
      [174.61, 261.63, 329.63, 392.0], // Fmaj9
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [146.83, 220.0, 261.63, 329.63], // Dm9
      [196.0, 246.94, 293.66, 392.0], // G6
    ],
    arps: [261.63, 329.63, 392.0, 523.25, 587.33, 659.25],
    stepSec: 0.65,
  },
  ambient: {
    chords: [
      [130.81, 196.0, 246.94, 369.99], // C Lydian
      [146.83, 220.0, 293.66, 392.0], // Dsus4
      [110.0, 164.81, 246.94, 329.63], // Am9
      [130.81, 196.0, 261.63, 329.63], // Cmaj7
    ],
    arps: [261.63, 369.99, 392.0, 493.88, 587.33],
    stepSec: 0.72,
  },
};

export async function buildVideoAudioBuffer(
  scene: FreeVideoScene,
  durationSec: number,
  narrationAudioDataUrl?: string
): Promise<AudioBuffer> {
  const sampleRate = 48000;
  const totalSamples = Math.max(sampleRate, Math.ceil(durationSec * sampleRate));
  const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);

  const moodKey =
    scene.audioMood && MOOD_SCALES[scene.audioMood] ? scene.audioMood : 'cinematic';
  const mood = MOOD_SCALES[moodKey];

  // Decode optional AI voiceover narration first so we know exact speech window for music ducking
  let decodedVoice: AudioBuffer | null = null;
  if (narrationAudioDataUrl) {
    try {
      const ab = dataUrlToArrayBuffer(narrationAudioDataUrl);
      decodedVoice = await offlineCtx.decodeAudioData(ab);
    } catch {
      decodedVoice = null;
    }
  }

  const musicBus = offlineCtx.createGain();
  const baseMusicLevel = decodedVoice ? 0.25 : 0.62;
  musicBus.gain.setValueAtTime(0.01, 0);
  musicBus.gain.linearRampToValueAtTime(baseMusicLevel, Math.min(0.6, durationSec * 0.2));

  if (decodedVoice) {
    const voiceStart = 0.35;
    const voiceEnd = Math.min(durationSec - 0.3, voiceStart + decodedVoice.duration);
    if (voiceEnd > voiceStart) {
      const voiceSrc = offlineCtx.createBufferSource();
      voiceSrc.buffer = decodedVoice;
      const voiceGain = offlineCtx.createGain();
      voiceGain.gain.setValueAtTime(0.96, voiceStart);
      if (voiceStart + decodedVoice.duration > durationSec - 0.15) {
        voiceGain.gain.setValueAtTime(0.96, Math.max(voiceStart, durationSec - 0.45));
        voiceGain.gain.linearRampToValueAtTime(0.001, durationSec - 0.05);
      }
      voiceSrc.connect(voiceGain);
      voiceGain.connect(offlineCtx.destination);
      voiceSrc.start(voiceStart);

      // Lift soundtrack back gently once narration finishes before final fade-out
      const fadeStart = Math.max(0.25, durationSec - 0.7);
      if (voiceEnd < fadeStart - 0.5) {
        musicBus.gain.setValueAtTime(baseMusicLevel, voiceEnd);
        musicBus.gain.linearRampToValueAtTime(
          0.54,
          Math.min(fadeStart - 0.05, voiceEnd + 0.65)
        );
      } else {
        musicBus.gain.setValueAtTime(baseMusicLevel, fadeStart);
      }
    } else {
      musicBus.gain.setValueAtTime(baseMusicLevel, Math.max(0.25, durationSec - 0.7));
    }
  } else {
    musicBus.gain.setValueAtTime(baseMusicLevel, Math.max(0.25, durationSec - 0.7));
  }

  // Smooth fade-out at end of video
  musicBus.gain.linearRampToValueAtTime(0.001, Math.max(0.3, durationSec - 0.03));
  musicBus.connect(offlineCtx.destination);

  // 1. Warm Stereo Pad Chords (changing every 4 seconds)
  const chordStep = 4;
  for (let start = 0, chordIdx = 0; start < durationSec; start += chordStep, chordIdx++) {
    const chord = mood.chords[chordIdx % mood.chords.length];
    const segDur = Math.min(chordStep + 0.4, durationSec - start);

    chord.forEach((freq, idx) => {
      const osc = offlineCtx.createOscillator();
      const filter = offlineCtx.createBiquadFilter();
      const g = offlineCtx.createGain();
      const panner = offlineCtx.createStereoPanner();

      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, start);

      panner.pan.setValueAtTime((idx - 1.5) * 0.28, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.14 : 0.08, start + 0.7);
      g.gain.setValueAtTime(idx === 0 ? 0.14 : 0.08, Math.max(start + 0.7, start + segDur - 0.6));
      g.gain.exponentialRampToValueAtTime(0.001, start + segDur);

      osc.connect(filter);
      filter.connect(g);
      g.connect(panner);
      panner.connect(musicBus);

      osc.start(start);
      osc.stop(start + segDur + 0.02);
    });
  }

  // 2. Melodic Arpeggio Notes
  for (let t = 0.25, step = 0; t < durationSec - 0.4; t += mood.stepSec, step++) {
    const freq = mood.arps[(step * 2 + Math.floor(step / 4)) % mood.arps.length];
    const noteDur = Math.min(mood.stepSec * 1.4, durationSec - t - 0.05);
    if (noteDur <= 0.08) break;

    const osc = offlineCtx.createOscillator();
    const g = offlineCtx.createGain();
    const panner = offlineCtx.createStereoPanner();

    osc.type = step % 3 === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, t);
    panner.pan.setValueAtTime(Math.sin(step * 0.9) * 0.45, t);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.075, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + noteDur);

    osc.connect(g);
    g.connect(panner);
    panner.connect(musicBus);

    osc.start(t);
    osc.stop(t + noteDur + 0.02);
  }

  // 3. Subtle Caption-Transition Chime / Swell
  const captionCount = Math.max(1, scene.captions?.length || 1);
  for (let c = 1; c < captionCount; c++) {
    const cueTime = (c / captionCount) * durationSec;
    if (cueTime >= durationSec - 0.4) break;
    const osc = offlineCtx.createOscillator();
    const g = offlineCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, cueTime);
    osc.frequency.exponentialRampToValueAtTime(1320, cueTime + 0.35);

    g.gain.setValueAtTime(0.001, cueTime);
    g.gain.linearRampToValueAtTime(0.05, cueTime + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, cueTime + 0.45);

    osc.connect(g);
    g.connect(musicBus);
    osc.start(cueTime);
    osc.stop(cueTime + 0.48);
  }

  // 3b. Subtle Deep Cinematic Sub-Pulse on Downbeats
  if (moodKey === 'energetic' || moodKey === 'dramatic' || moodKey === 'cinematic') {
    const pulseStep = moodKey === 'energetic' ? 0.6 : 1.0;
    for (let t = 0.05; t < durationSec - 0.35; t += pulseStep) {
      const sub = offlineCtx.createOscillator();
      const sg = offlineCtx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(92, t);
      sub.frequency.exponentialRampToValueAtTime(42, t + 0.22);
      sg.gain.setValueAtTime(0.001, t);
      sg.gain.linearRampToValueAtTime(moodKey === 'energetic' ? 0.16 : 0.11, t + 0.015);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      sub.connect(sg);
      sg.connect(musicBus);
      sub.start(t);
      sub.stop(t + 0.28);
    }
  }

  // 4. Atmospheric Soundscape (soft rain/waves shimmer)
  if (
    scene.motionStyle === 'rain' ||
    scene.motionStyle === 'waves' ||
    scene.motionStyle === 'aurora'
  ) {
    const noiseLen = Math.min(sampleRate * 4, totalSamples);
    const noiseBuf = offlineCtx.createBuffer(1, noiseLen, sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * 0.28;
    }
    const noiseSrc = offlineCtx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const bp = offlineCtx.createBiquadFilter();
    bp.type = scene.motionStyle === 'rain' ? 'bandpass' : 'lowpass';
    bp.frequency.setValueAtTime(scene.motionStyle === 'rain' ? 1400 : 420, 0);

    const ng = offlineCtx.createGain();
    ng.gain.setValueAtTime(scene.motionStyle === 'rain' ? 0.07 : 0.05, 0);

    noiseSrc.connect(bp);
    bp.connect(ng);
    ng.connect(musicBus);
    noiseSrc.start(0);
    noiseSrc.stop(durationSec - 0.02);
  }

  return offlineCtx.startRendering();
}

async function encodeAudioBufferToOpus(
  audioBuffer: AudioBuffer,
  audioEncoder: AudioEncoder,
  getEncoderError: () => Error | null
): Promise<void> {
  const sampleRate = audioBuffer.sampleRate;
  const numChannels = Math.min(2, audioBuffer.numberOfChannels);
  const totalFrames = audioBuffer.length;
  const chunkFrames = 960; // 20ms at 48kHz

  const left = audioBuffer.getChannelData(0);
  const right = numChannels > 1 ? audioBuffer.getChannelData(1) : left;

  for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
    const err = getEncoderError();
    if (err) throw err;

    const rawFrames = Math.min(chunkFrames, totalFrames - offset);
    const frames = rawFrames < 480 ? 480 : rawFrames;
    const planar = new Float32Array(frames * 2);
    planar.set(left.subarray(offset, offset + rawFrames), 0);
    planar.set(right.subarray(offset, offset + rawFrames), frames);

    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels: 2,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: planar,
    });
    audioEncoder.encode(audioData);
    audioData.close();

    if (offset % (chunkFrames * 25) === 0) {
      while (audioEncoder.encodeQueueSize > 16) {
        if (getEncoderError()) throw getEncoderError();
        await new Promise((r) => setTimeout(r, 4));
      }
    }
  }
}

async function renderFastWebCodecsWebm(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  aspectRatio: '16:9' | '9:16',
  scene: FreeVideoScene,
  loadedImages: HTMLImageElement[],
  particles: Particle[],
  clampedDuration: number,
  audioBuffer: AudioBuffer | null,
  includeOpusAudio: boolean,
  onProgress?: (percent: number) => void
): Promise<string> {
  const fps = clampedDuration <= 15 ? 24 : clampedDuration <= 45 ? 18 : 12;
  const totalFrames = Math.max(24, Math.round(clampedDuration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: 'V_VP8',
      width,
      height,
      frameRate: fps,
    },
    ...(includeOpusAudio && audioBuffer
      ? {
          audio: {
            codec: 'A_OPUS',
            numberOfChannels: 2,
            sampleRate: 48000,
          },
        }
      : {}),
    firstTimestampBehavior: 'offset',
  });

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: 'vp8',
    width,
    height,
    bitrate: 1_800_000,
    framerate: fps,
  });

  let audioEncoder: AudioEncoder | null = null;
  if (includeOpusAudio && audioBuffer && typeof AudioEncoder !== 'undefined') {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure({
      codec: 'opus',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 96_000,
    });
  }

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (encoderError) throw encoderError;
      const progress = i / Math.max(1, totalFrames - 1);
      const t = i / fps;

      drawSceneFrame(
        ctx,
        width,
        height,
        aspectRatio,
        scene,
        loadedImages,
        particles,
        progress,
        t
      );

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();

      if (i % 10 === 0) {
        onProgress?.(Math.min(92, Math.round((i / totalFrames) * 92)));
        while (videoEncoder.encodeQueueSize > 10) {
          if (encoderError) throw encoderError;
          await new Promise((r) => setTimeout(r, 4));
        }
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (audioEncoder && audioBuffer) {
      onProgress?.(95);
      await encodeAudioBufferToOpus(audioBuffer, audioEncoder, () => encoderError);
      if (encoderError) throw encoderError;
      await audioEncoder.flush();
      if (encoderError) throw encoderError;
    }

    await videoEncoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();
    onProgress?.(100);

    const blob = new Blob([muxer.target.buffer], { type: 'video/webm' });
    return blobToDataUrl(blob);
  } finally {
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
  }
}

export async function renderSceneToWebmVideo(
  scene: FreeVideoScene,
  referenceImageDataUrls: string[],
  aspectRatio: '16:9' | '9:16',
  durationSeconds: number,
  onProgress?: (percent: number) => void,
  narrationAudioDataUrl?: string
): Promise<string> {
  const clampedDuration = Math.min(180, Math.max(2, Number(durationSeconds) || 8));
  const width =
    clampedDuration > 60
      ? aspectRatio === '9:16'
        ? 540
        : 960
      : aspectRatio === '9:16'
        ? 720
        : 1280;
  const height =
    clampedDuration > 60
      ? aspectRatio === '9:16'
        ? 960
        : 540
      : aspectRatio === '9:16'
        ? 1280
        : 720;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('المتصفح لا يدعم معالجة الفيديو عبر Canvas.');
  }

  const loadedImages: HTMLImageElement[] = [];
  for (const url of referenceImageDataUrls.slice(0, 6)) {
    try {
      const el = await loadImageElement(url);
      loadedImages.push(el);
    } catch {
      // skip invalid image
    }
  }

  const particleCount = Math.min(
    80,
    Math.max(20, Number(scene.particlesCount) || 40)
  );
  const particles: Particle[] = Array.from({ length: particleCount }, (_, i) => ({
    x: ((i * 137.5) % 100) / 100,
    y: ((i * 73.1) % 100) / 100,
    r: 2 + (i % 5) * 1.4,
    speed: 0.15 + ((i * 19) % 10) * 0.04,
    phase: i * 0.6,
  }));

  // Synthesize stereo soundtrack + optional AI Arabic voiceover
  let audioBuffer: AudioBuffer | null = null;
  try {
    audioBuffer = await buildVideoAudioBuffer(
      scene,
      clampedDuration,
      narrationAudioDataUrl
    );
  } catch {
    audioBuffer = null;
  }

  // Ultra-fast offline WebCodecs encoding path (VP8 video + Opus stereo audio)
  if (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined'
  ) {
    try {
      const videoSupport = await VideoEncoder.isConfigSupported({
        codec: 'vp8',
        width,
        height,
        bitrate: 1_800_000,
        framerate: 24,
      });

      let opusSupported = false;
      if (
        audioBuffer &&
        typeof AudioEncoder !== 'undefined' &&
        typeof AudioData !== 'undefined'
      ) {
        try {
          const audioSupport = await AudioEncoder.isConfigSupported({
            codec: 'opus',
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 96_000,
          });
          opusSupported = Boolean(audioSupport.supported);
        } catch {
          opusSupported = false;
        }
      }

      if (videoSupport.supported) {
        try {
          return await renderFastWebCodecsWebm(
            canvas,
            ctx,
            width,
            height,
            aspectRatio,
            scene,
            loadedImages,
            particles,
            clampedDuration,
            audioBuffer,
            opusSupported,
            onProgress
          );
        } catch {
          if (opusSupported) {
            return await renderFastWebCodecsWebm(
              canvas,
              ctx,
              width,
              height,
              aspectRatio,
              scene,
              loadedImages,
              particles,
              clampedDuration,
              null,
              false,
              onProgress
            );
          }
          throw new Error('WebCodecs encoding failed');
        }
      }
    } catch {
      // Fall back to MediaRecorder if WebCodecs fails at runtime
    }
  }

  // Fallback: MediaRecorder real-time capture with mixed audio track
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
      ? 'video/webm;codecs=vp8,opus'
      : 'video/webm';

  const videoStream = canvas.captureStream(30);
  const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  let liveAudioCtx: AudioContext | null = null;

  if (audioBuffer) {
    try {
      liveAudioCtx = new AudioContext({ sampleRate: 48000 });
      const src = liveAudioCtx.createBufferSource();
      src.buffer = audioBuffer;
      const dest = liveAudioCtx.createMediaStreamDestination();
      src.connect(dest);
      src.start(0);
      combinedTracks.push(...dest.stream.getAudioTracks());
    } catch {
      // proceed video-only if live AudioContext fails
    }
  }

  const combinedStream = new MediaStream(combinedTracks);
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 2_200_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const recordingDone = new Promise<string>((resolve, reject) => {
    recorder.onstop = async () => {
      try {
        await liveAudioCtx?.close().catch(() => {});
        const blob = new Blob(chunks, { type: 'video/webm' });
        resolve(await blobToDataUrl(blob));
      } catch (err) {
        reject(err);
      }
    };
    recorder.onerror = () => reject(new Error('حدث خطأ أثناء تسجيل الفيديو.'));
  });

  const totalMs = clampedDuration * 1000;
  const startTime = performance.now();
  let lastReportedPct = -1;

  recorder.start(100);

  await new Promise<void>((resolveFrames) => {
    const drawFrame = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / totalMs);
      const t = elapsed / 1000;
      const pct = Math.min(99, Math.floor(progress * 100));
      if (pct !== lastReportedPct) {
        lastReportedPct = pct;
        onProgress?.(pct);
      }

      drawSceneFrame(
        ctx,
        width,
        height,
        aspectRatio,
        scene,
        loadedImages,
        particles,
        progress,
        t
      );

      if (elapsed < totalMs) {
        requestAnimationFrame(drawFrame);
      } else {
        onProgress?.(100);
        recorder.stop();
        resolveFrames();
      }
    };

    requestAnimationFrame(drawFrame);
  });

  return recordingDone;
}

export async function synthesizeCompositionToWav(
  composition: FreeMusicComposition
): Promise<string> {
  const bpm = Math.min(150, Math.max(65, Number(composition.tempoBpm) || 105));
  const beatSec = 60 / bpm;
  const notes = Array.isArray(composition.notes) ? composition.notes : [];

  const maxBeat = notes.reduce(
    (max, n) =>
      Math.max(max, (Number(n.startBeat) || 0) + (Number(n.durationBeats) || 1)),
    16
  );
  const totalSec = Math.min(35, Math.max(8, maxBeat * beatSec + 1.2));
  const sampleRate = 44100;

  const offlineCtx = new OfflineAudioContext(
    1,
    Math.ceil(totalSec * sampleRate),
    sampleRate
  );

  const validWave: OscillatorType =
    composition.waveform === 'triangle' || composition.waveform === 'sawtooth'
      ? composition.waveform
      : 'sine';

  for (const note of notes) {
    const freq = Math.min(1200, Math.max(80, Number(note.freq) || 261.63));
    const start = Math.max(0, (Number(note.startBeat) || 0) * beatSec);
    const dur = Math.max(0.12, (Number(note.durationBeats) || 0.5) * beatSec);
    const vol = Math.min(0.35, Math.max(0.04, Number(note.gain) || 0.18));

    if (start >= totalSec) continue;

    const osc = offlineCtx.createOscillator();
    const gainNode = offlineCtx.createGain();
    osc.type = validWave;
    osc.frequency.setValueAtTime(freq, start);

    gainNode.gain.setValueAtTime(0.001, start);
    gainNode.gain.linearRampToValueAtTime(vol, start + 0.03);
    gainNode.gain.exponentialRampToValueAtTime(
      0.001,
      Math.min(totalSec, start + dur)
    );

    osc.connect(gainNode);
    gainNode.connect(offlineCtx.destination);

    osc.start(start);
    osc.stop(Math.min(totalSec, start + dur + 0.02));
  }

  const audioBuffer = await offlineCtx.startRendering();
  const channelData = audioBuffer.getChannelData(0);

  const wavBuffer = new ArrayBuffer(44 + channelData.length * 2);
  const view = new DataView(wavBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + channelData.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, channelData.length * 2, true);

  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const sample = Math.max(-1, Math.min(1, channelData[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }

  const blob = new Blob([wavBuffer], { type: 'audio/wav' });
  return blobToDataUrl(blob);
}
