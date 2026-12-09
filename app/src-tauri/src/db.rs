//! SQLite persistence and schema migrations for the station catalogue.

use rusqlite::{Connection, Result};
use std::path::Path;
use std::sync::{Mutex, OnceLock};

static DATABASE: OnceLock<Mutex<Connection>> = OnceLock::new();

/// Open a database and apply every schema migration in one transaction.
pub fn open(path: &Path) -> Result<Connection> {
    let connection = Connection::open(path)?;
    migrate(&connection)?;
    Ok(connection)
}

/// Create the current schema, preserving data from older app versions.
pub fn migrate(connection: &Connection) -> Result<()> {
    connection.execute_batch("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;")?;
    let version: i64 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if version < 1 {
        connection.execute_batch("BEGIN IMMEDIATE;
            CREATE TABLE stations(id TEXT PRIMARY KEY,name TEXT NOT NULL,url TEXT NOT NULL,country TEXT NOT NULL DEFAULT '',countrycode TEXT NOT NULL DEFAULT '',tags TEXT NOT NULL DEFAULT '',place TEXT NOT NULL DEFAULT '',favicon TEXT,codec TEXT,bitrate INTEGER,clickcount INTEGER NOT NULL DEFAULT 0,votes INTEGER NOT NULL DEFAULT 0);
            CREATE VIRTUAL TABLE stations_fts USING fts5(name,tags,country,place,content='stations',content_rowid='rowid');
            CREATE TRIGGER stations_ai AFTER INSERT ON stations BEGIN INSERT INTO stations_fts(rowid,name,tags,country,place) VALUES(new.rowid,new.name,new.tags,new.country,new.place); END;
            CREATE TRIGGER stations_ad AFTER DELETE ON stations BEGIN INSERT INTO stations_fts(stations_fts,rowid,name,tags,country,place) VALUES('delete',old.rowid,old.name,old.tags,old.country,old.place); END;
            CREATE TRIGGER stations_au AFTER UPDATE ON stations BEGIN INSERT INTO stations_fts(stations_fts,rowid,name,tags,country,place) VALUES('delete',old.rowid,old.name,old.tags,old.country,old.place); INSERT INTO stations_fts(rowid,name,tags,country,place) VALUES(new.rowid,new.name,new.tags,new.country,new.place); END;
            CREATE TABLE my_stations(id TEXT PRIMARY KEY,position INTEGER NOT NULL,is_own INTEGER NOT NULL DEFAULT 0,name TEXT NOT NULL,url TEXT NOT NULL,country TEXT NOT NULL DEFAULT '',countrycode TEXT NOT NULL DEFAULT '',tags TEXT NOT NULL DEFAULT '',favicon TEXT,codec TEXT,bitrate INTEGER);
            CREATE TABLE recent(id TEXT PRIMARY KEY,played_at INTEGER NOT NULL);
            CREATE TABLE schedules(room_uuid TEXT PRIMARY KEY,json TEXT NOT NULL);
            CREATE TABLE kv(key TEXT PRIMARY KEY,value TEXT NOT NULL);
            PRAGMA user_version=1; COMMIT;")?;
    }
    if version < 2 {
        connection.execute_batch("BEGIN IMMEDIATE; ALTER TABLE stations ADD COLUMN homepage TEXT; PRAGMA user_version=2; COMMIT;")?;
    }
    Ok(())
}

/// Install the app-data database for command handlers.
pub fn initialize(path: &Path) -> Result<()> {
    let connection = open(path)?;
    DATABASE
        .set(Mutex::new(connection))
        .map_err(|_| rusqlite::Error::InvalidQuery)
}

/// Run a short database operation while holding the process-wide connection lock.
pub fn with<R>(operation: impl FnOnce(&Connection) -> Result<R>) -> Result<R> {
    let db = DATABASE.get().ok_or(rusqlite::Error::InvalidQuery)?;
    let connection = db.lock().map_err(|_| rusqlite::Error::InvalidQuery)?;
    operation(&connection)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migration_creates_all_required_tables_and_is_repeatable() {
        let connection = Connection::open_in_memory().unwrap();
        migrate(&connection).unwrap();
        migrate(&connection).unwrap();
        let count: i64 = connection.query_row("SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('stations','stations_fts','my_stations','recent','schedules','kv')", [], |row| row.get(0)).unwrap();
        assert_eq!(count, 6);
    }

    #[test]
    fn migration_adds_homepage_to_an_existing_catalogue() {
        let connection = Connection::open_in_memory().unwrap();
        migrate(&connection).unwrap();
        connection.execute("INSERT INTO stations(id,name,url) VALUES('station-1','Radio','https://stream.test')", []).unwrap();
        connection
            .execute_batch("ALTER TABLE stations DROP COLUMN homepage; PRAGMA user_version=1;")
            .unwrap();

        migrate(&connection).unwrap();
        connection
            .execute(
                "UPDATE stations SET homepage='https://radio.test' WHERE id='station-1'",
                [],
            )
            .unwrap();
        let homepage: String = connection
            .query_row(
                "SELECT homepage FROM stations WHERE id='station-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(homepage, "https://radio.test");
    }
}
