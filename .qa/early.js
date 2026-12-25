  function gamesViewEarly() {
    try { const s = localStorage.getItem("edgeline.gamesView.v1"); if (s === "cards" || s === "list" || s === "signals") return s; } catch (e) {}
    return window.matchMedia && window.matchMedia("(max-width:600px)").matches ? "list" : "cards";
  }
