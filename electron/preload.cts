// The bridge between the game page and the desktop app: a small typed API on `window.bombernova`
// (src/platform/bridge.d.ts). The preload is sandboxed, so it only uses Electron's contextBridge and ipcRenderer.
import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopBridge, DisplayState } from '../src/platform/bridge';

const bridge: DesktopBridge = {
  kind: 'desktop',
  info: () => ipcRenderer.invoke('bn:info'),
  readSave: (name) => ipcRenderer.invoke('bn:save:read', name),
  writeSave: (name, data) => ipcRenderer.invoke('bn:save:write', name, data),
  removeSave: (name) => ipcRenderer.invoke('bn:save:remove', name),
  setDisplay: (patch) => ipcRenderer.invoke('bn:display:set', patch),
  onDisplay(cb) {
    const h = (_e: Electron.IpcRendererEvent, s: DisplayState) => cb(s);
    ipcRenderer.on('bn:display', h);
    return () => {
      ipcRenderer.removeListener('bn:display', h);
    };
  },
  quit: () => ipcRenderer.send('bn:quit'),
};

contextBridge.exposeInMainWorld('bombernova', bridge);
