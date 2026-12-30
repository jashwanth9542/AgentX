const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agentxDesktop', {
  isElectron: true,
  platform: 'win32',
  discoverApps: () => ipcRenderer.invoke('agentx:discover-apps'),
  launchApp: (appId) => ipcRenderer.invoke('agentx:launch-app', appId),
  openExternalUrl: (url) => ipcRenderer.invoke('agentx:open-external-url', url),
  openFolder: (folderName) => ipcRenderer.invoke('agentx:open-folder', folderName),
  controlWindow: (action, processName) =>
    ipcRenderer.invoke('agentx:window-control', { action, processName }),
  setSystemVolume: (action) => ipcRenderer.invoke('agentx:system-volume', action),
  restoreMainWindow: () => ipcRenderer.invoke('agentx:restore-main'),
  minimizeMainWindow: () => ipcRenderer.invoke('agentx:minimize-main'),
  toggleFloatingRobot: (visible) =>
    ipcRenderer.invoke('agentx:toggle-floating-robot', visible),
  startBackgroundVoice: () => ipcRenderer.invoke('agentx:start-bg-voice'),
  stopBackgroundVoice: () => ipcRenderer.invoke('agentx:stop-bg-voice'),
  getVoiceDiagnostics: () => ipcRenderer.invoke('agentx:get-voice-diagnostics'),
  onBackgroundVoiceTranscript: (callback) => {
    const listener = (_event, text) => callback(text);
    ipcRenderer.on('agentx:bg-voice-transcript', listener);
    return () => ipcRenderer.removeListener('agentx:bg-voice-transcript', listener);
  },
  onBackgroundVoiceStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('agentx:bg-voice-status', listener);
    return () => ipcRenderer.removeListener('agentx:bg-voice-status', listener);
  },
  onBackgroundVoiceError: (callback) => {
    const listener = (_event, errText) => callback(errText);
    ipcRenderer.on('agentx:bg-voice-error', listener);
    return () => ipcRenderer.removeListener('agentx:bg-voice-error', listener);
  },
  onBackgroundVoiceInfo: (callback) => {
    const listener = (_event, info) => callback(info);
    ipcRenderer.on('agentx:bg-voice-info', listener);
    return () => ipcRenderer.removeListener('agentx:bg-voice-info', listener);
  },
});
