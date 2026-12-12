import { MusicProvider, Track } from './MusicProvider';
import { LocalAdapter } from './LocalAdapter';
import { SoundCloudAdapter } from './SoundCloudAdapter';

class MusicManager {
  private currentProvider: MusicProvider | null = null;
  private providers: Record<string, MusicProvider> = {
    'local': new LocalAdapter(),
    'soundcloud': new SoundCloudAdapter()
  };

  async setProvider(name: string): Promise<void> {
    const provider = this.providers[name];
    if (!provider) throw new Error(`Provider ${name} not found`);

    await provider.init();
    this.currentProvider = provider;
  }

  get activeProviderName(): string | null {
    return this.currentProvider ? this.currentProvider.name : null;
  }

  getProvider(name: string): MusicProvider | undefined {
    return this.providers[name];
  }

  private resolveTargetId(track: Track): string {
    if (track.source === 'soundcloud') {
      return track.url || track.id;
    }
    return track.id || track.url || '';
  }

  async activate(): Promise<void> {
    if (this.currentProvider && this.currentProvider.activate) {
      await this.currentProvider.activate();
    }
  }

  async search(query: string): Promise<Track[]> {
    if (!this.currentProvider) throw new Error("No active music provider");
    return await this.currentProvider.search(query);
  }

  async preload(track: Track): Promise<void> {
    if (!this.currentProvider || this.currentProvider.name !== track.source) {
      await this.setProvider(track.source);
    }
    if (this.currentProvider!.preload) {
      await this.currentProvider!.preload(this.resolveTargetId(track));
    }
  }

  async play(track: Track, delayMs: number = 0, startTimeOverrideMs?: number): Promise<void> {
    if (!this.currentProvider || this.currentProvider.name !== track.source) {
      await this.setProvider(track.source);
    }
    const startTimeMs = startTimeOverrideMs ?? ((track.startTime ?? 0) * 1000);
    await this.currentProvider!.play(this.resolveTargetId(track), delayMs, startTimeMs);
  }

  async seek(positionMs: number): Promise<void> {
    if (this.currentProvider && this.currentProvider.seek) {
      await this.currentProvider.seek(positionMs);
    }
  }

  async getCurrentTime(): Promise<number> {
    if (this.currentProvider && this.currentProvider.getCurrentTime) {
      return await this.currentProvider.getCurrentTime();
    }
    return 0;
  }

  isPlaying(): boolean {
    if (this.currentProvider && this.currentProvider.isPlaying) {
      return this.currentProvider.isPlaying();
    }
    return false;
  }

  async resume(): Promise<void> {
    if (this.currentProvider) {
      await this.currentProvider.resume();
    }
  }

  async pause(): Promise<void> {
    if (this.currentProvider) {
      await this.currentProvider.pause();
    }
  }

  async stop(): Promise<void> {
    if (this.currentProvider) {
      await this.currentProvider.stop();
    }
  }

  async getDuration(): Promise<number> {
    if (this.currentProvider && this.currentProvider.getDuration) {
      return await this.currentProvider.getDuration();
    }
    return 0;
  }

  async probeSnippet(url: string): Promise<boolean | null> {
    await this.setProvider('soundcloud');
    const provider = this.providers['soundcloud'] as SoundCloudAdapter;
    return provider.probeSnippet(url);
  }

  isSnippet(): boolean {
    return !!this.currentProvider?.isSnippet?.();
  }

  onEnded(callback: () => void): void {
    for (const key of Object.keys(this.providers)) {
      if (typeof this.providers[key].onEnded === 'function') {
        this.providers[key].onEnded!(callback);
      }
    }
  }
}

export const musicManager = new MusicManager();
