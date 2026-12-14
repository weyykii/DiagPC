const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function openHistory(directory, encryption) {
  const db = new DatabaseSync(path.join(directory, 'history.sqlite'));
  db.exec('CREATE TABLE IF NOT EXISTS scans (id TEXT PRIMARY KEY, summary TEXT, snapshot BLOB)');
  if (!db.prepare('PRAGMA user_version').get().user_version) {
    const file = path.join(directory, 'diag-history.json');
    let rows = [];
    if (fs.existsSync(file)) {
      try { rows = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch { console.warn('Historique précédent illisible'); }
    }
    const add = db.prepare('INSERT OR IGNORE INTO scans (id, summary) VALUES (?, ?)');
    if (Array.isArray(rows)) {
      for (const row of rows.slice(0, 50).reverse()) {
        if (typeof row?.id === 'string') add.run(row.id, JSON.stringify(row));
      }
    }
    db.exec('PRAGMA user_version = 1');
  }
  return {
    close() { db.close(); },
    list() {
      return db.prepare('SELECT summary FROM scans ORDER BY rowid DESC LIMIT 50').all()
        .map(row => JSON.parse(row.summary));
    },
    save(scan) {
      const { meta, data } = scan;
      const snapshot = encryption.encryptString(JSON.stringify(scan));
      const entry = { ...meta, local: true, summary: {
        model: data.system.model, cpu: data.cpu.brand, ramGb: data.memory.totalGb
      }};
      db.prepare('INSERT INTO scans VALUES (?, ?, ?)').run(meta.id, JSON.stringify(entry), snapshot);
      db.exec('DELETE FROM scans WHERE rowid NOT IN (SELECT rowid FROM scans ORDER BY rowid DESC LIMIT 50)');
    },
    read(id) {
      const row = db.prepare('SELECT snapshot FROM scans WHERE id = ?').get(id);
      return row?.snapshot ? JSON.parse(encryption.decryptString(Buffer.from(row.snapshot))) : null;
    },
    link(id, share) {
      const entry = this.list().find(row => row.id === id);
      if (entry) db.prepare('UPDATE scans SET summary = ? WHERE id = ?')
        .run(JSON.stringify({ ...entry, ...share }), id);
    },
    remove(id) {
      db.prepare('DELETE FROM scans WHERE id = ?').run(id);
    }
  };
}

module.exports = { openHistory };
