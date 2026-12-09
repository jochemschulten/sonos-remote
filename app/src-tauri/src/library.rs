//! Persistent combined favourites and user supplied streams.

use crate::catalog::Station;
use rusqlite::{params, Connection, OptionalExtension};

fn decode(row: &rusqlite::Row<'_>) -> rusqlite::Result<Station> {
    Ok(Station {
        id: row.get(0)?,
        name: row.get(1)?,
        url: row.get(2)?,
        country: row.get(3)?,
        countrycode: row.get(4)?,
        tags: row.get(5)?,
        favicon: row.get(6)?,
        codec: row.get(7)?,
        bitrate: row.get(8)?,
        is_own: Some(row.get::<_, i64>(9)? != 0),
        ..Default::default()
    })
}

pub fn list_in(connection: &Connection) -> rusqlite::Result<Vec<Station>> {
    let mut statement = connection.prepare("SELECT id,name,url,country,countrycode,tags,favicon,codec,bitrate,is_own FROM my_stations ORDER BY position,id")?;
    let rows = statement.query_map([], decode)?;
    rows.collect()
}

pub fn recent_in(connection: &Connection) -> rusqlite::Result<Vec<Station>> {
    let mut statement = connection.prepare("SELECT s.id,s.name,s.url,s.country,s.countrycode,s.tags,s.favicon,s.codec,s.bitrate,0 FROM recent r JOIN (SELECT id,name,url,country,countrycode,tags,favicon,codec,bitrate FROM stations UNION ALL SELECT id,name,url,country,countrycode,tags,favicon,codec,bitrate FROM my_stations WHERE id NOT IN (SELECT id FROM stations)) s ON s.id=r.id ORDER BY r.played_at DESC LIMIT 10")?;
    let rows = statement.query_map([], decode)?;
    rows.collect()
}

/// Seeds curated Dutch stations once, and only when the user's list is empty.
pub fn seed_if_needed_in(connection: &Connection) -> rusqlite::Result<()> {
    let transaction = connection.unchecked_transaction()?;
    let seeded: Option<String> = transaction
        .query_row("SELECT value FROM kv WHERE key='seeded'", [], |row| {
            row.get(0)
        })
        .optional()?;
    if seeded.is_some() {
        return Ok(());
    }

    let count: i64 =
        transaction.query_row("SELECT count(*) FROM my_stations", [], |row| row.get(0))?;
    if count == 0 {
        let preferred = [
            "NPO Radio 1",
            "NPO Radio 2",
            "NPO 3FM",
            "NPO Radio 4",
            "Qmusic",
            "Radio 538",
            "Sky Radio",
            "100% NL",
            "Sublime",
            "Radio 10",
        ];
        let curated = crate::curated::stations();
        let mut position = 0;
        for name in preferred {
            if let Some(station) = curated.iter().find(|station| station.name == name) {
                transaction.execute(
                    "INSERT OR IGNORE INTO my_stations(id,position,is_own,name,url,country,countrycode,tags,favicon,codec,bitrate) VALUES(?1,?2,0,?3,?4,?5,?6,?7,?8,?9,?10)",
                    params![station.id, position, station.name, station.url, station.country, station.countrycode, station.tags, station.favicon, station.codec, station.bitrate],
                )?;
                position += 1;
            }
        }
    }
    transaction.execute("INSERT INTO kv(key,value) VALUES('seeded','1')", [])?;
    transaction.commit()
}

/// Gives catalogue stations in the user's list a logo URL when they lack one, such as the curated
/// starter stations. Prefers the catalogue entry with the same stream, then the most played one
/// with the same name and country. Own streams are left alone.
pub fn fill_missing_favicons_in(connection: &Connection) -> rusqlite::Result<usize> {
    connection.execute(
        "UPDATE my_stations SET favicon=(SELECT favicon FROM (SELECT s.favicon, s.clickcount, s.url=my_stations.url AS same_stream FROM stations s WHERE s.favicon<>'' AND (s.url=my_stations.url OR (lower(s.name)=lower(my_stations.name) AND s.countrycode=my_stations.countrycode))) ORDER BY same_stream DESC, clickcount DESC LIMIT 1) WHERE is_own=0 AND COALESCE(favicon,'')=''",
        [],
    )
}

/// Seeds the starter stations once and fills in missing logo URLs from the catalogue.
pub fn seed_if_needed() -> Result<(), String> {
    crate::db::with(|connection| {
        seed_if_needed_in(connection)?;
        fill_missing_favicons_in(connection).map(|_| ())
    })
    .map_err(|error| error.to_string())
}

pub fn my_stations() -> Result<Vec<Station>, String> {
    crate::db::with(list_in).map_err(|error| error.to_string())
}
pub fn recent() -> Result<Vec<Station>, String> {
    crate::db::with(recent_in).map_err(|error| error.to_string())
}

/// Add a catalogue station to the combined list, or insert a user-owned stream.
pub fn add_in(connection: &Connection, station: &Station, own: bool) -> rusqlite::Result<()> {
    let position: i64 = connection.query_row(
        "SELECT COALESCE(MAX(position)+1,0) FROM my_stations",
        [],
        |row| row.get(0),
    )?;
    connection.execute("INSERT INTO my_stations(id,position,is_own,name,url,country,countrycode,tags,favicon,codec,bitrate) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11) ON CONFLICT(id) DO UPDATE SET name=excluded.name,url=excluded.url,country=excluded.country,countrycode=excluded.countrycode,tags=excluded.tags,favicon=excluded.favicon,codec=excluded.codec,bitrate=excluded.bitrate,is_own=excluded.is_own", params![station.id,position,own as i64,station.name,station.url,station.country,station.countrycode,station.tags,station.favicon,station.codec,station.bitrate])?;
    Ok(())
}

pub fn add(station: Station, own: bool) -> Result<(), String> {
    crate::db::with(|connection| add_in(connection, &station, own))
        .map_err(|error| error.to_string())
}

pub fn remove_in(connection: &Connection, id: &str) -> rusqlite::Result<()> {
    connection.execute("DELETE FROM my_stations WHERE id=?1", [id])?;
    Ok(())
}

pub fn remove(id: &str) -> Result<(), String> {
    crate::db::with(|connection| remove_in(connection, id)).map_err(|error| error.to_string())
}

pub fn reorder_in(connection: &Connection, ids: &[String]) -> rusqlite::Result<()> {
    let transaction = connection.unchecked_transaction()?;
    let mut statement = transaction.prepare("SELECT id FROM my_stations ORDER BY position,id")?;
    let existing = statement
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    drop(statement);
    let mut ordered = Vec::with_capacity(existing.len());
    for id in ids.iter().chain(existing.iter()) {
        if existing.contains(id) && !ordered.contains(id) {
            ordered.push(id.clone());
        }
    }
    for (position, id) in ordered.iter().enumerate() {
        transaction.execute(
            "UPDATE my_stations SET position=?1 WHERE id=?2",
            params![-(position as i64) - 1, id],
        )?;
    }
    for (position, id) in ordered.iter().enumerate() {
        transaction.execute(
            "UPDATE my_stations SET position=?1 WHERE id=?2",
            params![position as i64, id],
        )?;
    }
    transaction.commit()
}

pub fn reorder(ids: &[String]) -> Result<(), String> {
    crate::db::with(|connection| reorder_in(connection, ids)).map_err(|error| error.to_string())
}

pub fn push_recent_in(connection: &Connection, id: &str, played_at: i64) -> rusqlite::Result<()> {
    connection.execute("INSERT INTO recent(id,played_at) VALUES(?1,?2) ON CONFLICT(id) DO UPDATE SET played_at=excluded.played_at", params![id,played_at])?;
    connection.execute("DELETE FROM recent WHERE id NOT IN (SELECT id FROM recent ORDER BY played_at DESC LIMIT 10)", [])?;
    Ok(())
}

pub fn push_recent(id: &str) -> Result<(), String> {
    crate::db::with(|connection| {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        push_recent_in(connection, id, now)
    })
    .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fills_missing_favicons_from_catalogue_but_not_own_streams() {
        let connection = Connection::open_in_memory().unwrap();
        crate::db::migrate(&connection).unwrap();
        let catalogue = [
            (
                "a",
                "Qmusic",
                "https://q.test/live",
                "https://q.test/small.png",
                5,
            ),
            (
                "b",
                "Qmusic",
                "https://q.test/other",
                "https://q.test/big.png",
                90,
            ),
            (
                "c",
                "Radio X",
                "https://x.test/live",
                "https://x.test/logo.png",
                1,
            ),
        ];
        for (id, name, url, favicon, clicks) in catalogue {
            connection
                .execute(
                    "INSERT INTO stations(id,name,url,countrycode,favicon,clickcount) VALUES(?1,?2,?3,'NL',?4,?5)",
                    params![id, name, url, favicon, clicks],
                )
                .unwrap();
        }
        let mine = |id: &str, name: &str, url: &str| Station {
            id: id.into(),
            name: name.into(),
            url: url.into(),
            countrycode: "NL".into(),
            ..Default::default()
        };
        add_in(
            &connection,
            &mine("1", "Qmusic", "https://q.test/live"),
            false,
        )
        .unwrap();
        add_in(
            &connection,
            &mine("2", "qmusic", "https://q.test/elsewhere"),
            false,
        )
        .unwrap();
        add_in(
            &connection,
            &mine("3", "Radio X", "https://x.test/live"),
            true,
        )
        .unwrap();
        fill_missing_favicons_in(&connection).unwrap();
        let favicons: Vec<Option<String>> = list_in(&connection)
            .unwrap()
            .into_iter()
            .map(|station| station.favicon)
            .collect();
        assert_eq!(
            favicons,
            vec![
                Some("https://q.test/small.png".into()),
                Some("https://q.test/big.png".into()),
                None
            ]
        );
    }

    #[test]
    fn favorites_order_removal_own_stream_and_recent_limit() {
        let connection = Connection::open_in_memory().unwrap();
        crate::db::migrate(&connection).unwrap();
        for index in 0..12 {
            let station = Station {
                id: index.to_string(),
                name: format!("Station {index}"),
                url: format!("https://example.test/{index}"),
                ..Default::default()
            };
            add_in(&connection, &station, index == 11).unwrap();
            connection
                .execute(
                    "INSERT INTO stations(id,name,url) VALUES(?1,?2,?3)",
                    params![station.id, station.name, station.url],
                )
                .unwrap();
            push_recent_in(&connection, &station.id, index).unwrap();
        }
        let list = list_in(&connection).unwrap();
        assert_eq!(list.len(), 12);
        assert_eq!(list[11].is_own, Some(true));
        reorder_in(&connection, &["11".into(), "10".into(), "9".into()]).unwrap();
        assert_eq!(list_in(&connection).unwrap()[0].id, "11");
        push_recent_in(&connection, "9", 20).unwrap();
        let recents = recent_in(&connection).unwrap();
        assert_eq!(recents.len(), 10);
        assert_eq!(recents[0].id, "9");
        assert_eq!(
            recents.iter().filter(|station| station.id == "9").count(),
            1
        );
        remove_in(&connection, "2").unwrap();
        assert_eq!(list_in(&connection).unwrap().len(), 11);
    }

    #[test]
    fn seeds_curated_stations_once_and_preserves_a_cleared_list() {
        let connection = Connection::open_in_memory().unwrap();
        crate::db::migrate(&connection).unwrap();
        seed_if_needed_in(&connection).unwrap();
        let first = list_in(&connection).unwrap();
        assert!(!first.is_empty());
        assert_eq!(first[0].name, "NPO Radio 1");
        assert!(first.iter().any(|station| station.name == "NPO Radio 2"));
        connection.execute("DELETE FROM my_stations", []).unwrap();
        seed_if_needed_in(&connection).unwrap();
        assert!(list_in(&connection).unwrap().is_empty());
    }
}
