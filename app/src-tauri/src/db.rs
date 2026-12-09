use rusqlite::{Connection, Result};
pub fn open(path: &std::path::Path) -> Result<Connection> {
    let c = Connection::open(path)?;
    c.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS stations(id TEXT PRIMARY KEY,name TEXT,url TEXT,country TEXT,countrycode TEXT,tags TEXT,clickcount INTEGER DEFAULT 0,votes INTEGER DEFAULT 0); CREATE VIRTUAL TABLE IF NOT EXISTS stations_fts USING fts5(name,tags,country,place,content='stations',content_rowid='rowid'); CREATE TABLE IF NOT EXISTS library(id TEXT PRIMARY KEY,json TEXT,ord INTEGER); CREATE TABLE IF NOT EXISTS recents(id TEXT PRIMARY KEY,json TEXT,played INTEGER);")?;
    Ok(c)
}
