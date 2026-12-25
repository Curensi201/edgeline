  function gamesSignals(L, games) {
    // v23.4: Signals shows the alive trends plus any Think Twice flag (line moves stay on the Matchup page)
    const rows = games.map((g) => { const a = analyze(L, g); return a ? { L, g, a, best: g.state === "pre" ? bestPick(a) : null } : null; }).filter(Boolean);
    if (!rows.some((r) => r.g.state === "pre")) return '<div class="empty">Signals are for upcoming games. Every game in this view has started or finished.</div>';
    return '<div class="today sigleague">' + signalsList(rows, thinkTwice(rows)) + "</div>";
  }
