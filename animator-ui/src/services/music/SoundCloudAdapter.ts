import { MusicProvider, Track } from './MusicProvider';

export class SoundCloudAdapter implements MusicProvider {
  readonly name = 'soundcloud';

  private widget: any = null;
  private playTimeout: ReturnType<typeof setTimeout> | null = null;
  private endedCallback: (() => void) | null = null;
  private currentTrackUrl: string | null = null;
  private currentPositionMs: number = 0;
  private pendingSeekMs: number | null = null;
  private hasStartedCurrentTrack: boolean = false;
  private playing: boolean = false;
  private eventsBound: boolean = false;
  private loadPromise: Promise<void> | null = null;
  private ignoreProgressUntil: number = 0;

  async init(): Promise<void> {
    return new Promise((resolve) => {
      let container = document.getElementById('soundcloud-player');
      let iframe: HTMLIFrameElement;

      if (!container) {
        container = document.createElement('div');
        container.id = 'soundcloud-player';
        container.style.position = 'absolute';
        container.style.left = '-9999px';
        container.style.width = '200px';
        container.style.height = '200px';

        iframe = document.createElement('iframe');
        iframe.id = 'sc-iframe';
        iframe.width = '200';
        iframe.height = '200';
        iframe.allow = 'autoplay; encrypted-media';
        // Load a dummy track initially
        iframe.src = 'https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/293&auto_play=false';
        container.appendChild(iframe);
        document.body.appendChild(container);
      } else {
        iframe = document.getElementById('sc-iframe') as HTMLIFrameElement;
      }

      const bindEvents = () => {
        if (!this.widget) return;
        const Events = (window as any).SC?.Widget?.Events;
        if (!Events) {
          resolve();
          return;
        }
        if (!this.eventsBound) {
          this.eventsBound = true;
          this.widget.bind(Events.READY, () => {
            resolve();
          });
          this.widget.bind(Events.PLAY, () => {
            this.hasStartedCurrentTrack = true;
            this.playing = true;
            if (this.pendingSeekMs !== null) {
              const target = this.pendingSeekMs;
              this.pendingSeekMs = null;
              this.currentPositionMs = target;
              try {
                this.widget.seekTo(target);
              } catch {
                // Ignore widget errors
              }
            }
          });
          this.widget.bind(Events.PAUSE, () => {
            this.playing = false;
          });
          this.widget.bind(Events.PLAY_PROGRESS, (data: any) => {
            if (
              this.pendingSeekMs === null &&
              Date.now() >= this.ignoreProgressUntil &&
              data &&
              typeof data.currentPosition === 'number'
            ) {
              this.currentPositionMs = data.currentPosition;
            }
          });
          this.widget.bind(Events.FINISH, () => {
            this.playing = false;
            if (this.endedCallback) this.endedCallback();
          });
        } else {
          resolve();
        }
      };

      if (!document.getElementById('sc-widget-api')) {
        const script = document.createElement('script');
        script.id = 'sc-widget-api';
        script.src = 'https://w.soundcloud.com/player/api.js';
        script.onload = () => {
          this.widget = (window as any).SC.Widget(iframe);
          bindEvents();
        };
        document.head.appendChild(script);
      } else {
        if (!this.widget && (window as any).SC?.Widget) {
          this.widget = (window as any).SC.Widget(iframe);
        }
        bindEvents();
      }
    });
  }

  onEnded(callback: () => void): void {
    this.endedCallback = callback;
  }

  private static readonly SNIP_DURATION_MS = 30000;
  private snippet: boolean = false;

  isSnippet(): boolean {
    return this.snippet;
  }

  private getCurrentSound(): Promise<any> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 1500);
      try {
        this.widget.getCurrentSound((s: any) => {
          clearTimeout(timer);
          resolve(s || null);
        });
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });
  }

  /**
   * Loads a track (without playing) to find out whether it is a Go+ 30s preview.
   * Returns null if undetermined.
   */
  async probeSnippet(trackUrl: string): Promise<boolean | null> {
    if (!this.widget) return null;
    await this.loadTrackInWidget(trackUrl, false);
    const sound = await this.getCurrentSound();
    if (!sound || typeof sound.policy !== 'string') return null;
    this.snippet = sound.policy.toUpperCase() === 'SNIP';
    return this.snippet;
  }

  async getDuration(): Promise<number> {
    if (!this.widget) return 0;
    if (this.loadPromise) {
      await this.loadPromise;
    }
    const sound = await this.getCurrentSound();
    if (sound) {
      this.snippet = String(sound.policy || '').toUpperCase() === 'SNIP';
      if (this.snippet) {
        const d = Number(sound.duration) || SoundCloudAdapter.SNIP_DURATION_MS;
        return Math.min(d, SoundCloudAdapter.SNIP_DURATION_MS);
      }
    }
    return new Promise((resolve) => {
      let resolved = false;
      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          resolve(0);
        }
      }, 1500);
      try {
        this.widget.getDuration((dur: number) => {
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            resolve(this.snippet ? Math.min(dur || 0, SoundCloudAdapter.SNIP_DURATION_MS) : (dur || 0));
          }
        });
      } catch {
        if (!resolved) {
          resolved = true;
          clearTimeout(timer);
          resolve(0);
        }
      }
    });
  }

  async getCurrentTime(): Promise<number> {
    return this.currentPositionMs;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  async seek(positionMs: number): Promise<void> {
    const safeMs = Math.max(0, positionMs);
    this.currentPositionMs = safeMs;
    this.ignoreProgressUntil = Date.now() + 600;
    if (!this.widget) return;

    if (this.hasStartedCurrentTrack && this.playTimeout === null) {
      this.pendingSeekMs = this.playing ? null : safeMs;
      try {
        this.widget.seekTo(safeMs);
      } catch {
        // Ignore seek failure
      }
    } else {
      this.pendingSeekMs = safeMs;
    }
  }

  async search(query: string): Promise<Track[]> {
    if (query.includes("soundcloud.com")) {
      return [{
        id: query,
        title: "Lien SoundCloud",
        artist: "Inconnu",
        duration: 30000,
        source: 'soundcloud'
      }];
    }
    throw new Error("Collez un lien SoundCloud complet.");
  }

  async activate(): Promise<void> {
    // No-op
  }

  private loadTrackInWidget(trackUrl: string, autoPlay: boolean): Promise<void> {
    this.currentTrackUrl = trackUrl;
    this.snippet = false;
    this.hasStartedCurrentTrack = false;
    this.playing = false;
    this.loadPromise = new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const timer = setTimeout(done, 2500);
      this.widget.load(trackUrl, {
        auto_play: autoPlay,
        hide_related: true,
        show_comments: false,
        show_user: false,
        show_reposts: false,
        visual: false,
        callback: () => {
          clearTimeout(timer);
          done();
        }
      });
    });
    return this.loadPromise;
  }

  async preload(trackUrl: string): Promise<void> {
    if (!this.widget) return;
    if (this.currentTrackUrl === trackUrl) return; // already loaded/loading

    this.currentPositionMs = 0;
    this.pendingSeekMs = null;
    await this.loadTrackInWidget(trackUrl, false);
  }

  async play(trackUrl: string, delayMs: number = 0, startTimeMs: number = 0): Promise<void> {
    if (!this.widget) {
      console.warn("SoundCloud widget not initialized. Call init() first.");
      return;
    }

    if (this.playTimeout) {
      clearTimeout(this.playTimeout);
      this.playTimeout = null;
    }

    const safeStartMs = Math.max(0, startTimeMs);
    this.currentPositionMs = safeStartMs;
    const needsLoad = this.currentTrackUrl !== trackUrl;

    if (needsLoad) {
      this.pendingSeekMs = safeStartMs > 0 ? safeStartMs : null;
      await this.loadTrackInWidget(trackUrl, delayMs === 0);
    } else {
      if (this.loadPromise) {
        await this.loadPromise;
      }
      if (this.hasStartedCurrentTrack) {
        this.pendingSeekMs = null;
        this.ignoreProgressUntil = Date.now() + 600;
        this.widget.seekTo(safeStartMs);
      } else {
        this.pendingSeekMs = safeStartMs > 0 ? safeStartMs : null;
        if (safeStartMs === 0) {
          try {
            this.widget.seekTo(0);
          } catch {
            // Ignore
          }
        }
      }
      if (delayMs === 0) {
        this.widget.play();
      }
    }

    if (delayMs > 0) {
      this.playTimeout = setTimeout(() => {
        this.playTimeout = null;
        if (!needsLoad && this.hasStartedCurrentTrack) {
          const target = this.pendingSeekMs ?? safeStartMs;
          this.pendingSeekMs = null;
          this.widget.seekTo(target);
        }
        this.widget.play();
      }, delayMs);
    }
  }

  async resume(): Promise<void> {
    if (this.widget) {
      this.playing = true;
      this.widget.play();
    }
  }

  async pause(): Promise<void> {
    if (this.playTimeout) {
      clearTimeout(this.playTimeout);
      this.playTimeout = null;
    }
    this.playing = false;
    if (this.widget) this.widget.pause();
  }

  async stop(): Promise<void> {
    if (this.playTimeout) {
      clearTimeout(this.playTimeout);
      this.playTimeout = null;
    }
    this.playing = false;
    this.pendingSeekMs = null;
    this.currentPositionMs = 0;
    if (this.widget) this.widget.pause();
  }
}
