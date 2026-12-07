'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// 화면에 열어 주는 창구는 둘뿐이다. 부르기(call)와 듣기(on).
contextBridge.exposeInMainWorld('skywarden', {
  call(name, payload) {
    return ipcRenderer.invoke('skywarden:call', name, payload);
  },
  onMenu(callback) {
    ipcRenderer.on('skywarden:menu', (_event, command) => callback(command));
  },
  platform: process.platform,
});
