if (typeof chrome !== "undefined" && chrome.devtools?.panels) {
  chrome.devtools.panels.create(
    "Devivance",
    "icons/icon32.png",
    "src/devtools/panel.html",
    (_panel) => {
      // Main panel mounted cleanly
    }
  );

  if (chrome.devtools.panels.elements?.createSidebarPane) {
    chrome.devtools.panels.elements.createSidebarPane("Devivance Trace", (sidebar) => {
      sidebar.setPage("src/devtools/sidebar.html");
      sidebar.setHeight("360px");
    });
  }
}
