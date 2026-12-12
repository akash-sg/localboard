// Updates come from this project's GitHub releases. The only thing the desktop app uses the
// internet for, and nothing is downloaded unless the person says yes.
const { app, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');

module.exports = function checkForUpdates(win) {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = false;
  autoUpdater.logger = console;
  autoUpdater.on('update-available', async ({ version }) => {
    const { response } = await dialog.showMessageBox(win, {
      message: `Localboard ${version} is available`,
      detail: 'Your boards are kept. The app restarts after the download.',
      buttons: ['Update now', 'Later'],
      defaultId: 1, // an accidental Enter must not start a download
      cancelId: 1,
    });
    if (response === 0) autoUpdater.downloadUpdate().catch(() => dialog.showErrorBox('Update failed', 'Please try again later.'));
  });
  autoUpdater.on('download-progress', ({ percent }) => win.setProgressBar(percent / 100));
  autoUpdater.on('update-downloaded', () => autoUpdater.quitAndInstall());
  autoUpdater.checkForUpdates().catch(() => {}); // offline is fine
};
