import { MusicProvider, Track } from './MusicProvider';

const BASE_URL = `${import.meta.env.VITE_BACKEND_URL}/api`;

export class LocalAdapter implements MusicProvider {
  readonly name = 'local';
  private audio: HTMLAudioElement | null = null;
  private playTimeout: ReturnType<typeof setTimeout> | null = null;
  private endedCallback: (() => void) | null = null;
  private pendingStartSec: number | null = null;
  private delayedTargetSec: number | null = null;
  private metadataSeekHandler: (() => void) | null = null;

  async init(): Promise<void> {
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.addEventListener('ended', () => {
        if (this.endedCallback) this.endedCallback();
      });
    }
  }

  onEnded(callback: () => void): void {
    this.endedCallback = callback;
  }

  private clearMetadataSeekHandler(): void {
    if (this.metadataSeekHandler && this.audio) {
      this.audio.removeEventListener('loadedmetadata', this.metadataSeekHandler);
    }
    this.metadataSeekHandler = null;
  }

  private applyAudioPosition(targetSec: number): void {
    if (!this.audio) return;
    this.clearMetadataSeekHandler();

    const safeSec = Math.max(0, targetSec);
    if (this.audio.readyState >= 1) {
      const dur = this.audio.duration;
      const clampedSec =
        !isNaN(dur) && isFinite(dur) && dur > 0
          ? Math.min(safeSec, Math.max(0, dur - 0.25))
          : safeSec;
      try {
        this.audio.currentTime = clampedSec;
      } catch {
        // Ignore DOMException if media is momentarily not seekable
      }
      this.pendingStartSec = null;
    } else {
      this.pendingStartSec = safeSec;
      this.metadataSeekHandler = () => {
        this.metadataSeekHandler = null;
        if (this.pendingStartSec !== null) {
          const sec = this.pendingStartSec;
          this.pendingStartSec = null;
          this.applyAudioPosition(sec);
        }
      };
      this.audio.addEventListener('loadedmetadata', this.metadataSeekHandler, { once: true });
    }
  }

  async getDuration(): Promise<number> {
    if (this.audio && !isNaN(this.audio.duration) && isFinite(this.audio.duration) && this.audio.duration > 0) {
      return this.audio.duration * 1000;
    }
    return new Promise((resolve) => {
      if (!this.audio) return resolve(0);
      let timer: ReturnType<typeof setTimeout> | null = null;
      const onLoaded = () => {
        cleanup();
        resolve(this.audio && !isNaN(this.audio.duration) && isFinite(this.audio.duration) ? this.audio.duration * 1000 : 0);
      };
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.audio?.removeEventListener('loadedmetadata', onLoaded);
        this.audio?.removeEventListener('durationchange', onLoaded);
        this.audio?.removeEventListener('canplay', onLoaded);
      };
      this.audio.addEventListener('loadedmetadata', onLoaded);
      this.audio.addEventListener('durationchange', onLoaded);
      this.audio.addEventListener('canplay', onLoaded);
      timer = setTimeout(() => {
        cleanup();
        resolve(this.audio && !isNaN(this.audio.duration) && isFinite(this.audio.duration) ? this.audio.duration * 1000 : 0);
      }, 1500);
    });
  }

  async getCurrentTime(): Promise<number> {
    if (this.playTimeout !== null && this.delayedTargetSec !== null) {
      return this.delayedTargetSec * 1000;
    }
    if (this.pendingStartSec !== null) {
      return this.pendingStartSec * 1000;
    }
    if (this.audio && !isNaN(this.audio.currentTime) && isFinite(this.audio.currentTime)) {
      return this.audio.currentTime * 1000;
    }
    return 0;
  }

  isPlaying(): boolean {
    return Boolean(this.audio && !this.audio.paused && !this.audio.ended);
  }

  async seek(positionMs: number): Promise<void> {
    if (!this.audio) return;
    const targetSec = Math.max(0, positionMs / 1000);
    if (this.playTimeout !== null) {
      this.delayedTargetSec = targetSec;
    }
    this.applyAudioPosition(targetSec);
  }

  async search(_query: string): Promise<Track[]> {
    return Promise.resolve([]); // Le mode de recherche natif est désactivé au profit des dialogs système.
  }

  async preload(trackId: string): Promise<void> {
    if (!this.audio) return;
    const url = trackId.startsWith('http') ? trackId : `${BASE_URL}/stream?path=${encodeURIComponent(trackId)}`;
    if (this.audio.src === url) return;

    this.clearMetadataSeekHandler();
    this.pendingStartSec = null;
    this.audio.src = url;
    this.audio.load();
  }

  async play(trackId: string, delayMs: number = 0, startTimeMs: number = 0): Promise<void> {
    if (!this.audio) throw new Error("Audio player not initialized");

    const startSec = Math.max(0, startTimeMs / 1000);
    const url = trackId.startsWith('http') ? trackId : `${BASE_URL}/stream?path=${encodeURIComponent(trackId)}`;
    if (this.audio.src !== url) {
      this.clearMetadataSeekHandler();
      this.audio.src = url;
      this.audio.load();
    }

    if (this.playTimeout) {
      clearTimeout(this.playTimeout);
      this.playTimeout = null;
    }

    this.applyAudioPosition(startSec);

    if (delayMs > 0) {
      this.delayedTargetSec = startSec;
      this.playTimeout = setTimeout(() => {
        this.playTimeout = null;
        if (this.audio) {
          const target = this.delayedTargetSec ?? startSec;
          this.delayedTargetSec = null;
          this.applyAudioPosition(target);
          this.audio.play().catch(() => {});
        }
      }, delayMs);
    } else {
      this.delayedTargetSec = null;
      this.audio.play().catch(() => {});
    }
  }

  async activate(): Promise<void> {
    if (this.audio) {
      this.audio.play().then(() => this.audio?.pause()).catch(() => {});
    }
  }

  async resume(): Promise<void> {
    if (this.audio) {
      this.audio.play().catch((err) => console.warn("Local audio resume failed", err));
    }
  }

  async pause(): Promise<void> {
    if (this.playTimeout) {
      clearTimeout(this.playTimeout);
      this.playTimeout = null;
      this.delayedTargetSec = null;
    }
    if (this.audio) {
      this.audio.pause();
    }
  }

  async stop(): Promise<void> {
    if (this.playTimeout) {
      clearTimeout(this.playTimeout);
      this.playTimeout = null;
    }
    this.delayedTargetSec = null;
    this.pendingStartSec = null;
    this.clearMetadataSeekHandler();
    if (this.audio) {
      this.audio.pause();
      try {
        this.audio.currentTime = 0;
      } catch {
        // Ignore if no media loaded
      }
    }
  }
}
