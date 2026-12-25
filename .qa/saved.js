  // v23.4: a finished game that has dropped out of the schedule data, rebuilt from the official tracker
  // record (teams, date, final score). Only real saved values are used.
  function savedGameFromRecord(L, gid) {
    const R = window.ProofUI ? window.ProofUI.getRecord() : null; if (!R || !R.picks) return null;
    const rs = R.picks.filter((r) => r.L === L && String(r.gid) === String(gid)); if (!rs.length) return null;
    const r = rs.find((x) => x.homeScore != null && x.awayScore != null) || rs[0];
    const lg = D.getLeague(L) || { teams: {} };
    const team = (sd) => { const ab = r[sd]; const t = Object.values(lg.teams || {}).find((x) => x.abbr === ab); return Object.assign({ id: t ? t.id : ab, abbr: ab, name: r[sd + "Name"] || (t && t.name) || ab, logo: t ? t.logo : "" , records: {} }, t ? { id: t.id, logo: t.logo, name: t.name } : {}); };
    const fin = r.homeScore != null && r.awayScore != null;
    const home = team("home"), away = team("away");
    if (fin) { home.score = r.homeScore; away.score = r.awayScore; home.winner = r.homeScore > r.awayScore; away.winner = r.awayScore > r.homeScore; }
    return { id: String(gid), league: L, date: r.date, state: fin ? "post" : "pre", srcState: fin ? "post" : "pre", statusText: fin ? "Final" : "", home, away, odds: null, fromRecord: true };
  }
