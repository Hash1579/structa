const { app } = require('electron');
const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');

app.whenReady().then(() => {
  try {
    const dbPath = path.join(os.homedir(), '.structra', 'structra.db');
    const db = new Database(dbPath);
    console.log('--- RACKS ---');
    console.log(db.prepare('SELECT id, name FROM racks').all());
    console.log('--- SHELVES ---');
    console.log(db.prepare('SELECT id, name, rack_id FROM shelves').all());
    console.log('--- PAGES ---');
    console.log(db.prepare('SELECT id, title, shelf_id FROM pages').all());
  } catch (err) {
    console.error('Error reading DB:', err);
  } finally {
    app.quit();
  }
});
