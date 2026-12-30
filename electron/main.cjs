const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  screen,
  shell,
} = require('electron');
const { execFile, spawn } = require('node:child_process');
const path = require('node:path');

const ALLOWLISTED_BUILTIN_APPS = {
  calculator: { exe: 'calc.exe', label: 'Calculator' },
  calc: { exe: 'calc.exe', label: 'Calculator' },
  notepad: { exe: 'notepad.exe', label: 'Notepad' },
  paint: { exe: 'mspaint.exe', label: 'Paint' },
  mspaint: { exe: 'mspaint.exe', label: 'Paint' },
};

const ALLOWLISTED_USER_FOLDERS = {
  documents: 'documents',
  downloads: 'downloads',
  desktop: 'desktop',
  pictures: 'pictures',
  music: 'music',
  videos: 'videos',
};

let mainWindow = null;
let floatingWindow = null;
let bgVoiceProc = null;
let isQuitting = false;
const discoveredAppsMap = new Map();

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#04060d',
    title: 'AgentX — Desktop Companion',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.AGENTX_DEV_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('minimize', () => {
    if (floatingWindow && !floatingWindow.isDestroyed()) {
      floatingWindow.showInactive();
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      if (floatingWindow && !floatingWindow.isDestroyed()) {
        floatingWindow.showInactive();
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createFloatingRobotWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const width = 124;
  const height = 148;
  floatingWindow = new BrowserWindow({
    width,
    height,
    x: workArea.x + workArea.width - width - 24,
    y: workArea.y + workArea.height - height - 24,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  void floatingWindow.loadFile(path.join(__dirname, 'floating-robot.html'));
  floatingWindow.on('closed', () => {
    floatingWindow = null;
  });
}

function runPowerShell(script) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 10000 },
      (err, stdout, stderr) => {
        if (err) {
          resolve({ ok: false, stdout: '', error: stderr || err.message });
          return;
        }
        resolve({ ok: true, stdout: (stdout || '').trim() });
      }
    );
  });
}

// 1. Dynamic Windows Start Menu Application Discovery (Get-StartApps)
ipcMain.handle('agentx:discover-apps', async () => {
  const res = await runPowerShell(
    'Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress'
  );
  if (!res.ok || !res.stdout) {
    return { ok: false, apps: [], error: res.error || 'Discovery failed' };
  }
  try {
    const raw = JSON.parse(res.stdout);
    const list = Array.isArray(raw) ? raw : [raw];
    discoveredAppsMap.clear();
    const apps = [];
    for (const item of list) {
      if (item && typeof item.Name === 'string' && typeof item.AppID === 'string') {
        const cleanName = item.Name.trim();
        const cleanId = item.AppID.trim();
        if (cleanName && cleanId) {
          discoveredAppsMap.set(cleanId, cleanName);
          apps.push({
            id: `win-${cleanId}`,
            appId: cleanId,
            name: cleanName,
            destination: `shell:AppsFolder\\${cleanId}`,
          });
        }
      }
    }
    return { ok: true, apps };
  } catch {
    return { ok: false, apps: [], error: 'Failed to parse Start Menu index' };
  }
});

// 2. Allowlisted App Launching (built-in safe Windows apps + discovered Get-StartApps cache)
ipcMain.handle('agentx:launch-app', async (_event, appIdOrKey) => {
  if (typeof appIdOrKey !== 'string' || !appIdOrKey.trim()) {
    return { ok: false, error: 'INVALID_APP_ID' };
  }
  const key = appIdOrKey.trim().toLowerCase();
  const builtin = ALLOWLISTED_BUILTIN_APPS[key];
  if (builtin) {
    return new Promise((resolve) => {
      execFile(builtin.exe, [], { windowsHide: false }, (err) => {
        if (err) {
          resolve({ ok: false, error: err.message });
          return;
        }
        resolve({ ok: true, name: builtin.label });
      });
    });
  }

  // Match either exact AppID or case-insensitive Start Menu app name
  let resolvedAppId = discoveredAppsMap.has(appIdOrKey) ? appIdOrKey : null;
  if (!resolvedAppId) {
    for (const [id, name] of discoveredAppsMap.entries()) {
      if (name.toLowerCase() === key || name.toLowerCase().includes(key)) {
        resolvedAppId = id;
        break;
      }
    }
  }
  if (!resolvedAppId) {
    return {
      ok: false,
      error: 'DISALLOWED_OR_UNKNOWN_APP',
      message: `Application "${appIdOrKey}" was not found in the allowlisted Windows index.`,
    };
  }
  return new Promise((resolve) => {
    execFile(
      'explorer.exe',
      [`shell:AppsFolder\\${resolvedAppId}`],
      { windowsHide: true },
      (err) => {
        if (err) {
          resolve({ ok: false, error: err.message });
          return;
        }
        resolve({ ok: true, name: discoveredAppsMap.get(resolvedAppId) });
      }
    );
  });
});

// 2B. Open Allowlisted Public HTTPS URL in Default System Browser
ipcMain.handle('agentx:open-external-url', async (_event, rawUrl) => {
  if (typeof rawUrl !== 'string') {
    return { ok: false, error: 'INVALID_URL' };
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'ONLY_HTTPS_ALLOWED' };
    }
    await shell.openExternal(parsed.toString());
    return { ok: true, url: parsed.toString() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'OPEN_EXTERNAL_FAILED' };
  }
});

// 2C. Open Standard User Folder safely via app.getPath
ipcMain.handle('agentx:open-folder', async (_event, folderKey) => {
  const mapped =
    typeof folderKey === 'string' ? ALLOWLISTED_USER_FOLDERS[folderKey.toLowerCase()] : null;
  if (!mapped) {
    return { ok: false, error: 'DISALLOWED_FOLDER' };
  }
  const errStr = await shell.openPath(app.getPath(mapped));
  if (errStr) {
    return { ok: false, error: errStr };
  }
  return { ok: true, folder: mapped };
});

// 3. Window Control: focus, minimize, graceful close (no arbitrary commands)
ipcMain.handle('agentx:window-control', async (_event, payload) => {
  const action = payload?.action;
  const processName = payload?.processName;
  if (
    !['focus', 'minimize', 'close'].includes(action) ||
    typeof processName !== 'string' ||
    !/^[a-zA-Z0-9._ -]{1,64}$/.test(processName)
  ) {
    return { ok: false, error: 'INVALID_WINDOW_REQUEST' };
  }

  const safeName = processName.replace(/'/g, '');
  let ps = '';
  if (action === 'close') {
    ps = `$p = Get-Process -Name '${safeName}' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($p) { $p.CloseMainWindow() | Out-Null; 'OK' } else { 'NOT_FOUND' }`;
  } else if (action === 'minimize') {
    ps = `Add-Type -Name W -Namespace A -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int c);'; $p = Get-Process -Name '${safeName}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if ($p) { [A.W]::ShowWindowAsync($p.MainWindowHandle, 6) | Out-Null; 'OK' } else { 'NOT_FOUND' }`;
  } else {
    ps = `Add-Type -Name W -Namespace A -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int c);'; $p = Get-Process -Name '${safeName}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if ($p) { [A.W]::ShowWindowAsync($p.MainWindowHandle, 9) | Out-Null; [A.W]::SetForegroundWindow($p.MainWindowHandle) | Out-Null; 'OK' } else { 'NOT_FOUND' }`;
  }
  const res = await runPowerShell(ps);
  return { ok: res.ok && res.stdout === 'OK', status: res.stdout || res.error };
});

// 4. System Volume & Mute Controls
ipcMain.handle('agentx:system-volume', async (_event, action) => {
  if (!['up', 'down', 'mute', 'unmute'].includes(action)) {
    return { ok: false, error: 'INVALID_VOLUME_ACTION' };
  }
  const keyCode =
    action === 'up' ? '175' : action === 'down' ? '174' : '173';
  const script = `$ws = New-Object -ComObject WScript.Shell; $ws.SendKeys([char]${keyCode}); 'OK'`;
  const res = await runPowerShell(script);
  return { ok: res.ok };
});

// 5. Floating Robot & Main Dashboard Controls
ipcMain.handle('agentx:restore-main', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  return { ok: true };
});

ipcMain.handle('agentx:minimize-main', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.minimize();
    if (floatingWindow && !floatingWindow.isDestroyed()) {
      floatingWindow.showInactive();
    }
  }
  return { ok: true };
});

ipcMain.handle('agentx:toggle-floating-robot', (_event, visible) => {
  if (!floatingWindow || floatingWindow.isDestroyed()) return { ok: false };
  if (visible) floatingWindow.showInactive();
  else floatingWindow.hide();
  return { ok: true };
});

// 6. Windows Background Speech Recognition (System.Speech.Recognition)
let bgVoiceStarting = false;
let bgVoiceDiagnostics = {
  engine: 'Windows System.Speech.Recognition',
  installedRecognizers: [],
  activeRecognizer: null,
  status: 'STOPPED',
  lastError: null,
};

function broadcastVoiceInfo(partial) {
  bgVoiceDiagnostics = { ...bgVoiceDiagnostics, ...partial };
  mainWindow?.webContents.send('agentx:bg-voice-info', bgVoiceDiagnostics);
  floatingWindow?.webContents.send('agentx:bg-voice-info', bgVoiceDiagnostics);
}

function stopBackgroundVoiceProcess() {
  bgVoiceStarting = false;
  if (bgVoiceProc) {
    try {
      bgVoiceProc.kill();
    } catch {
      // Ignore
    }
    bgVoiceProc = null;
  }
  broadcastVoiceInfo({ status: 'STOPPED' });
}

ipcMain.handle('agentx:get-voice-diagnostics', async () => {
  if (bgVoiceDiagnostics.installedRecognizers.length === 0) {
    const psProbe = `
      Add-Type -AssemblyName System.Speech
      [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | ForEach-Object {
        Write-Output ($_.Name + ' (' + $_.Culture.Name + ')')
      }
    `;
    const res = await runPowerShell(psProbe);
    if (res.ok && res.stdout) {
      const list = res.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      bgVoiceDiagnostics.installedRecognizers = list;
    }
  }
  return { ok: true, ...bgVoiceDiagnostics };
});

ipcMain.handle('agentx:start-bg-voice', () => {
  if (bgVoiceProc || bgVoiceStarting) return { ok: true, alreadyRunning: true };
  bgVoiceStarting = true;
  bgVoiceDiagnostics.lastError = null;
  const psScript = `
    $ErrorActionPreference = 'Stop'
    try {
      Add-Type -AssemblyName System.Speech
      $installed = @([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers())
      if ($installed.Count -eq 0) {
        Write-Output 'ERROR:No Windows Speech Recognizers installed. Install an English speech pack in Windows Settings.'
        exit 1
      }
      $recNames = $installed | ForEach-Object { $_.Name + ' (' + $_.Culture.Name + ')' }
      Write-Output ('RECOGNIZERS:' + ($recNames -join '; '))

      $selected = $installed | Where-Object { $_.Culture.Name -eq 'en-IN' } | Select-Object -First 1
      if (-not $selected) { $selected = $installed | Where-Object { $_.Culture.Name -eq 'en-US' } | Select-Object -First 1 }
      if (-not $selected) { $selected = $installed | Where-Object { $_.Culture.Name -eq 'en-GB' } | Select-Object -First 1 }
      if (-not $selected) { $selected = $installed | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' } | Select-Object -First 1 }
      if (-not $selected) { $selected = $installed | Select-Object -First 1 }

      Write-Output ('ACTIVE_RECOGNIZER:' + $selected.Name + ' (' + $selected.Culture.Name + ')')
      $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine($selected)

      $choices = New-Object System.Speech.Recognition.Choices
      $choices.Add([string[]]@(
        'AgentX open Calculator',
        'AgentX open Notepad',
        'AgentX open YouTube',
        'AgentX open WhatsApp',
        'AgentX open Google',
        'AgentX open Gmail',
        'AgentX open Settings',
        'Hey Mama',
        'Hey Mava',
        'Hey Bro',
        'Hey AgentX',
        'Open Calculator',
        'Open Notepad',
        'Open YouTube',
        'Open WhatsApp',
        'Minimise AgentX',
        'Minimize AgentX',
        'Restore AgentX'
      ))
      $gb = New-Object System.Speech.Recognition.GrammarBuilder
      $gb.Culture = $selected.Culture
      $gb.Append($choices)
      $cmdGrammar = New-Object System.Speech.Recognition.Grammar($gb)
      $cmdGrammar.Name = 'AgentXCommands'
      $rec.LoadGrammar($cmdGrammar)
      $rec.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))

      try {
        $rec.SetInputToDefaultAudioDevice()
      } catch {
        Write-Output ('ERROR:Microphone unavailable or Windows mic permission denied: ' + $_.Exception.Message)
        exit 1
      }

      Write-Output 'STATUS:LISTENING'
      [Console]::Out.Flush()
      while ($true) {
        $res = $rec.Recognize()
        if ($res -and $res.Text) {
          Write-Output ('TRANSCRIPT:' + $res.Text)
          [Console]::Out.Flush()
        }
      }
    } catch {
      Write-Output ('ERROR:' + $_.Exception.Message)
      [Console]::Out.Flush()
      exit 1
    }
  `;
  try {
    bgVoiceProc = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { windowsHide: true }
    );
    bgVoiceStarting = false;
    bgVoiceProc.stdout.on('data', (chunk) => {
      const lines = chunk.toString('utf8').split(/\r?\n/);
      for (const line of lines) {
        if (line.startsWith('TRANSCRIPT:')) {
          const text = line.slice('TRANSCRIPT:'.length).trim();
          if (text) {
            mainWindow?.webContents.send('agentx:bg-voice-transcript', text);
          }
        } else if (line.startsWith('RECOGNIZERS:')) {
          const raw = line.slice('RECOGNIZERS:'.length).trim();
          const list = raw ? raw.split(';').map((s) => s.trim()).filter(Boolean) : [];
          broadcastVoiceInfo({ installedRecognizers: list });
        } else if (line.startsWith('ACTIVE_RECOGNIZER:')) {
          const active = line.slice('ACTIVE_RECOGNIZER:'.length).trim();
          broadcastVoiceInfo({ activeRecognizer: active || null });
        } else if (line.startsWith('STATUS:')) {
          const st = line.slice('STATUS:'.length).trim();
          broadcastVoiceInfo({ status: st });
          mainWindow?.webContents.send('agentx:bg-voice-status', st);
          floatingWindow?.webContents.send('agentx:bg-voice-status', st);
        } else if (line.startsWith('ERROR:')) {
          const errMsg = line.slice('ERROR:'.length).trim();
          broadcastVoiceInfo({ lastError: errMsg, status: 'ERROR' });
          mainWindow?.webContents.send('agentx:bg-voice-error', errMsg);
          floatingWindow?.webContents.send('agentx:bg-voice-error', errMsg);
        }
      }
    });
    bgVoiceProc.stderr.on('data', (chunk) => {
      const errText = chunk.toString('utf8').trim();
      if (errText) {
        broadcastVoiceInfo({ lastError: errText });
        mainWindow?.webContents.send('agentx:bg-voice-error', errText);
      }
    });
    bgVoiceProc.on('exit', () => {
      bgVoiceProc = null;
      bgVoiceStarting = false;
      broadcastVoiceInfo({ status: 'STOPPED' });
      mainWindow?.webContents.send('agentx:bg-voice-status', 'STOPPED');
      floatingWindow?.webContents.send('agentx:bg-voice-status', 'STOPPED');
    });
    return { ok: true };
  } catch (err) {
    bgVoiceProc = null;
    bgVoiceStarting = false;
    const msg = err instanceof Error ? err.message : 'Failed to start speech engine';
    broadcastVoiceInfo({ lastError: msg, status: 'ERROR' });
    return { ok: false, error: msg };
  }
});

ipcMain.handle('agentx:stop-bg-voice', () => {
  stopBackgroundVoiceProcess();
  return { ok: true };
});

app.whenReady().then(() => {
  createMainWindow();
  createFloatingRobotWindow();

  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopBackgroundVoiceProcess();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
