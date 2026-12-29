// The bridge between the game page and the desktop app: a small typed API on `window.bombernova`
// (src/platform/bridge.d.ts). The preload is sandboxed, so it only uses Electron's contextBridge and ipcRenderer.
import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopBridge, DisplayState, NetIncoming } from '../src/platform/bridge';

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
  rating: { call: (op, body) => ipcRenderer.invoke('bn:rating', op, body ?? {}) },
  net: {
    host: (code, build, spec) => ipcRenderer.invoke('bn:net:host', code, build, spec),
    join: (code, build) => ipcRenderer.invoke('bn:net:join', code, build),
    joinLobby: (lobby, build, ranked) => ipcRenderer.invoke('bn:net:joinLobby', lobby, build, ranked === true),
    quick: (build, spec) => ipcRenderer.invoke('bn:net:quick', build, spec),
    leave: () => ipcRenderer.send('bn:net:leave'),
    invite: () => ipcRenderer.send('bn:net:invite'),
    setOpen: (open) => ipcRenderer.send('bn:net:open', open),
    send: (batch) => ipcRenderer.send('bn:net:send', batch),
    onIncoming(cb) {
      const h = (_e: Electron.IpcRendererEvent, r: NetIncoming) => cb(r);
      ipcRenderer.on('bn:net:in', h);
      ipcRenderer.send('bn:net:ready');
      return () => {
        ipcRenderer.removeListener('bn:net:in', h);
      };
    },
  },
};

contextBridge.exposeInMainWorld('bombernova', bridge);
