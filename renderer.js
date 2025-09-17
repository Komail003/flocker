// Listen for args
window.electronAPI.onArgs((data) => {
  document.getElementById("action").innerText = "Action: " + data.action;
  document.getElementById("folder").innerText = "Folder: " + data.folder;
});

// Handle close button
document.getElementById("closeBtn").addEventListener("click", () => {
  window.electronAPI.closeApp();
});
