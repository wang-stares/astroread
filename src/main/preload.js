/* 星阅 AstroRead — 预加载桥接 */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (ch, ...args) => ipcRenderer.invoke(ch, ...args);

// 启动快照一次同步取回（主进程只读内存里的存档与静态路径，耗时在毫秒级），避免首屏渲染前串行等待多次 IPC
let boot = null;
try { boot = ipcRenderer.sendSync('app:boot'); } catch (err) { boot = null; }

contextBridge.exposeInMainWorld('omni', {
  boot: boot,
  platform: process.platform,
  probe: process.env.OMNI_STARTUP_PROBE === '1',
  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggleMaximize'),
    close: () => ipcRenderer.send('win:close'),
    onMaximized: (cb) => ipcRenderer.on('win:maximized', (_e, v) => cb(!!v))
  },
  paths: () => invoke('app:paths'),
  materialInfo: () => invoke('app:materialInfo'),
  launchInfo: () => invoke('app:launchInfo'),
  setLaunchAtLogin: (enabled) => invoke('app:setLaunchAtLogin', !!enabled),
  onMaterialChanged: (cb) => {
    const listener = (_e, info) => { try { cb(info || null); } catch (err) {} };
    ipcRenderer.on('app:materialChanged', listener);
    return () => ipcRenderer.removeListener('app:materialChanged', listener);
  },
  peekOpenPaths: () => invoke('app:peekOpenPaths'),
  rendererReady: () => invoke('app:rendererReady'),
  onOpenPaths: (cb) => {
    const listener = (_e, paths) => { try { cb(paths || []); } catch (err) {} };
    ipcRenderer.on('app:openPaths', listener);
    return () => ipcRenderer.removeListener('app:openPaths', listener);
  },
  onShowUpdatePanel: (cb) => {
    const listener = () => { try { cb(); } catch (err) {} };
    ipcRenderer.on('app:showUpdatePanel', listener);
    return () => ipcRenderer.removeListener('app:showUpdatePanel', listener);
  },
  listDir: (p) => invoke('fs:listDir', p),
  listFiles: (ps) => invoke('fs:listFiles', ps),
  stat: (p) => invoke('fs:stat', p),
  readBuffer: (p, opts) => invoke('fs:readBuffer', p, opts),
  readText: (p, opts) => invoke('fs:readText', p, opts),
  writeText: (p, text, opts) => invoke('fs:writeText', p, text, opts),
  writeBuffer: (p, data) => invoke('fs:writeBuffer', p, data),
  writeNewBuffer: (p, data) => invoke('fs:writeNewBuffer', p, data),
  extractDoc: (p) => invoke('fs:extractDoc', p),
  uniqueSibling: (p, ext, suffix) => invoke('fs:uniqueSibling', p, ext, suffix),
  renameEntry: (p, newName) => invoke('fs:rename', p, newName),
  moveEntry: (p, destDir) => invoke('fs:move', p, destDir),
  trashEntry: (p) => invoke('fs:trash', p),
  deleteEntry: (p) => invoke('fs:delete', p),
  pickMoveFolder: (p) => invoke('dialog:pickMoveFolder', p),
  archiveList: (p) => invoke('archive:list', p),
  archiveExtract: (archivePath, entryName) => invoke('archive:extract', archivePath, entryName),
  resolveUrl: (base, rel) => invoke('fs:resolveUrl', base, rel),
  openPath: (p) => invoke('fs:openPath', p),
  showInFolder: (p) => invoke('fs:showInFolder', p),
  openExternal: (u) => invoke('fs:openExternal', u),
  getStore: () => invoke('store:get'),
  setStore: (patch) => invoke('store:set', patch),
  update: {
    getState: () => invoke('update:getState'),
    check: () => invoke('update:check'),
    download: () => invoke('update:download'),
    cancel: () => invoke('update:cancel'),
    install: () => invoke('update:install'),
    openInstaller: () => invoke('update:openInstaller'),
    openRelease: () => invoke('update:openRelease'),
    openDownload: () => invoke('update:openDownload'),
    setSettings: (patch) => invoke('update:setSettings', patch),
    onState: (cb) => {
      const listener = (_e, state) => { try { cb(state || null); } catch (err) {} };
      ipcRenderer.on('update:state', listener);
      return () => ipcRenderer.removeListener('update:state', listener);
    }
  },
  openFilesDialog: () => invoke('dialog:openFiles'),
  openFolderDialog: () => invoke('dialog:openFolder'),
  pathForFile: (file) => {
    try { return webUtils.getPathForFile(file); } catch (e) { return (file && file.path) || ''; }
  },
  test: {
    shot: (name) => invoke('test:shot', name),
    size: () => invoke('test:size'),
    resize: (w, h) => ipcRenderer.send('test:resize', w, h),
    log: (...a) => ipcRenderer.send('test:log', ...a),
    done: () => ipcRenderer.send('test:done')
  }
});