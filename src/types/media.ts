export type MediaPlaybackSource = 'none' | 'youtube' | 'local';

export type MediaPlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'ended'
  | 'autoplay_blocked'
  | 'error';

export interface LocalMediaTrack {
  id: string;
  name: string;
  cleanTitle: string;
  kind: 'audio' | 'video';
  mimeType: string;
  objectUrl: string;
  sizeBytes: number;
}

export interface MediaControlCommand {
  action:
    | 'open_media_center'
    | 'play_my_music'
    | 'play_local_track'
    | 'play_youtube_url'
    | 'pause'
    | 'resume'
    | 'stop'
    | 'next'
    | 'previous'
    | 'seek_forward'
    | 'seek_backward'
    | 'volume_up'
    | 'volume_down'
    | 'mute'
    | 'unmute'
    | 'toggle_repeat'
    | 'toggle_shuffle';
  query?: string;
}
