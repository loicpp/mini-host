export interface Track {
  id: string;
  title: string;
  artist: string;
  year?: number;
  startTime?: number; // in seconds
  duration: number; // in milliseconds
  source: 'local' | 'soundcloud';
  url?: string;
  isTemporary?: boolean;
  isCertified?: boolean;
}

export interface MusicProvider {
  /**
   * Identifies the provider name
   */
  readonly name: string;

  /**
   * Initializes the provider (load SDKs, authenticate, etc.)
   */
  init(): Promise<void>;

  /**
   * Activates the audio context synchronously on user interaction
   */
  activate?(): Promise<void>;

  /**
   * Searches for a track
   */
  search(query: string): Promise<Track[]>;

  /**
   * Preloads a track by its ID
   */
  preload?(trackId: string): Promise<void>;

  /**
   * Plays a track by its ID, optionally after a delay and starting at startTimeMs
   */
  play(trackId: string, delayMs?: number, startTimeMs?: number): Promise<void>;

  /**
   * Seeks the current track to the given position in ms
   */
  seek?(positionMs: number): Promise<void>;

  /**
   * Gets the current playback position in ms
   */
  getCurrentTime?(): Promise<number>;

  /**
   * Returns true if audio is currently playing
   */
  isPlaying?(): boolean;

  /**
   * Resumes the paused track
   */
  resume(): Promise<void>;

  /**
   * Pauses the current track
   */
  pause(): Promise<void>;

  /**
   * Stops the current track entirely
   */
  stop(): Promise<void>;

  /**
   * Gets the duration of the current track in ms
   */
  getDuration?(): Promise<number>;

  /**
   * True if the current track is only partially playable (e.g. SoundCloud Go+ 30s preview)
   */
  isSnippet?(): boolean;

  /**
   * Registers a callback when the track finishes playing
   */
  onEnded?(callback: () => void): void;
}
