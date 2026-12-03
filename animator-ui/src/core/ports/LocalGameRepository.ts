import { Track } from '../../services/music/MusicProvider';

export interface LocalGameData {
  localTracks: Track[];
  playedTracks: string[];
  sort?: string;
  sortDirection?: 'asc' | 'desc';
  hidePlayedTracks?: boolean;
  corrupted?: boolean;
  error?: string;
}

export interface LastGameConfig {
  id: string;
  version?: string | null;
}

export interface LocalGameRepository {
  saveGameData(data: Partial<LocalGameData>): Promise<void>;
  loadGame(): Promise<LocalGameData | null>;
  saveConfig(config: { lastGame?: LastGameConfig | null; language?: string; hasSeenTutorial?: boolean }): Promise<void>;
  closeProjector(): Promise<void>;
}
