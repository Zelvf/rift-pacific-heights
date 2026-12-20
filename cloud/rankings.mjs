// A paid life has one ledger row. Settlement retries cannot create extra kills.
export class Rankings {
  constructor(sql) {
    this.sql = sql;
    sql.exec(
      "CREATE TABLE IF NOT EXISTS callsigns (player TEXT PRIMARY KEY, name TEXT NOT NULL)",
    );
    sql.exec(
      "CREATE INDEX IF NOT EXISTS elimination_winners ON stakes(recipient) WHERE reason='Elimination'",
    );
    this.invalidate();
  }
  invalidate() {
    this.revision = (this.revision || 0) + 1;
    this.ranked = null;
  }
  recordName(player, name) {
    const clean = String(name)
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 14);
    if (!clean) return;
    this.sql.exec(
      "INSERT INTO callsigns(player,name) VALUES(?,?) ON CONFLICT(player) DO UPDATE SET name=excluded.name",
      player,
      clean,
    );
    this.invalidate();
  }
  snapshot(player) {
    if (!this.ranked) {
      const rows = this.sql
        .exec(`SELECT recipient AS player, count(*) AS kills, callsigns.name AS name
        FROM stakes LEFT JOIN callsigns ON callsigns.player=stakes.recipient
        WHERE reason='Elimination' AND recipient IS NOT NULL AND recipient<>owner
        GROUP BY recipient ORDER BY kills DESC,recipient ASC`);
      this.ranked = new Map();
      let previous,
        rank = 0;
      for (const { player, name, kills } of rows) {
        if (kills !== previous) rank = this.ranked.size + 1;
        previous = kills;
        this.ranked.set(player, {
          rank,
          name: name || "Scout-" + player.slice(-5),
          kills,
        });
      }
      this.top = [...this.ranked.values()].slice(0, 50);
    }
    const mine = this.ranked.get(player);
    return {
      top: this.top,
      total: this.ranked.size,
      me: player ? mine || { rank: null, kills: 0 } : null,
      myIndex: mine ? this.top.indexOf(mine) : -1,
    };
  }
}
