import type { PersonalityModeId, RoomEnvironmentPreset } from '../../types/agentx';

export interface RoomPalette {
  wallTop: string;
  wallBottom: string;
  sideWall: string;
  floorTop: string;
  floorBottom: string;
  trim: string;
  rugOuter: string;
  rugInner: string;
  deskTop: string;
  deskFront: string;
  deskLeg: string;
  shelfWood: string;
  curtain: string;
  lampShade: string;
  lampGlow: string;
  accentPrimary: string;
  accentSecondary: string;
  textPrimary: string;
  textMuted: string;
}

export const ROOM_PALETTES: Record<PersonalityModeId, RoomPalette> = {
  mava: {
    wallTop: '#2b2548',
    wallBottom: '#3c3163',
    sideWall: '#231d3d',
    floorTop: '#352b4a',
    floorBottom: '#231b33',
    trim: '#4f427a',
    rugOuter: '#b8a4ff',
    rugInner: '#ff9b7b',
    deskTop: '#f5eadf',
    deskFront: '#dec8b6',
    deskLeg: '#5b4b8a',
    shelfWood: '#d9c0ad',
    curtain: '#c7b8ff',
    lampShade: '#ff9472',
    lampGlow: 'rgba(255, 162, 118, 0.34)',
    accentPrimary: '#a78bfa',
    accentSecondary: '#ff8f70',
    textPrimary: '#fffaf5',
    textMuted: '#d6cef0',
  },
  bestie: {
    wallTop: '#3e273a',
    wallBottom: '#56344d',
    sideWall: '#311e2e',
    floorTop: '#452c3b',
    floorBottom: '#2b1a25',
    trim: '#6d445f',
    rugOuter: '#fbc4d8',
    rugInner: '#ffd7be',
    deskTop: '#fff1e6',
    deskFront: '#ebd0bf',
    deskLeg: '#8c5a74',
    shelfWood: '#e7c9b8',
    curtain: '#f9c6d7',
    lampShade: '#ffb199',
    lampGlow: 'rgba(255, 185, 150, 0.36)',
    accentPrimary: '#f48fb1',
    accentSecondary: '#ffb899',
    textPrimary: '#fff8f5',
    textMuted: '#f0cfe0',
  },
  study: {
    wallTop: '#233447',
    wallBottom: '#324a62',
    sideWall: '#1b2838',
    floorTop: '#2b3d4a',
    floorBottom: '#1c2832',
    trim: '#49657f',
    rugOuter: '#bae2f5',
    rugInner: '#bfe3cc',
    deskTop: '#f7f1e3',
    deskFront: '#dfd4be',
    deskLeg: '#4b6b82',
    shelfWood: '#d8cbb4',
    curtain: '#cde7f5',
    lampShade: '#f5d491',
    lampGlow: 'rgba(245, 212, 145, 0.32)',
    accentPrimary: '#7dd3fc',
    accentSecondary: '#86efac',
    textPrimary: '#faf7f0',
    textMuted: '#c8dce8',
  },
  professional: {
    wallTop: '#232d2b',
    wallBottom: '#313e3b',
    sideWall: '#1b2321',
    floorTop: '#293230',
    floorBottom: '#1a201f',
    trim: '#455752',
    rugOuter: '#cbe3d8',
    rugInner: '#e7e1d6',
    deskTop: '#f2ede4',
    deskFront: '#d6cfc2',
    deskLeg: '#475953',
    shelfWood: '#cfc7b8',
    curtain: '#d8e2dc',
    lampShade: '#e8d7b9',
    lampGlow: 'rgba(232, 215, 185, 0.28)',
    accentPrimary: '#6ee7b7',
    accentSecondary: '#cbd5e1',
    textPrimary: '#f8faf8',
    textMuted: '#c8d6d1',
  },
};

export function resolveRoomEnvironment(
  preset: RoomEnvironmentPreset
): Exclude<RoomEnvironmentPreset, 'auto'> {
  if (preset !== 'auto') return preset;
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 17) return 'sunny-morning';
  if (hour >= 17 && hour < 20) return 'golden-sunset';
  if (hour >= 20 && hour < 22) return 'rainy-evening';
  return 'cozy-midnight';
}

export const ROOM_ENVIRONMENT_LABELS: Record<RoomEnvironmentPreset, string> = {
  auto: 'Auto (Local Time)',
  'sunny-morning': 'Sunny Morning',
  'golden-sunset': 'Golden Sunset',
  'rainy-evening': 'Rainy Evening',
  'cozy-midnight': 'Cozy Midnight',
};
