//! The character's recharging counters (entries and keys: Daily Dungeon, Shugo keys, Odyle...), shown in game as
//! "base (+charged) / max". The server sends them all on entering the world and one at a time when one changes
//! (packets_daily_dungeon_20261025_214625: Daily Dungeon 0(+10) → 0(+9) on entering it; packets_shugo_20261025_220103:
//! Shugo keys 0(+7) → 0(+6) on taking a festival reward, as the game's tooltip). The max values are not in the packets:
//! the widget keeps them (src/widget/charBar.ts).
//!
//! An entry: `<kind u8> <id u32 LE>`, then by the bits of kind: 0x01 an u64 (unknown: 7 h in ms on some), 0x02 another
//! u64 (1 h in ms on id 3: packets_20261202_162614 16:28:55, 28 of its 29 lists had it and were thrown away), 0x04 the base
//! (varint), 0x08 the charged (varint); a missing one is 0.
//! `0B 61 <count varint> <entry>…`: all of them, on entering the world (so a new character replaces the last one's).
//! `0C 61 00 <entry> <u8>`: one that changed.
//! Ids seen: 1 Shugo keys, 4 Nightmare (2(+2) → 1(+2) entering it, packets_nightmare_20261025_232845), 8 Beritra keys (1 → 0 using one, packets_beritra_20261025_223047), 101 Daily Dungeon, 60000001 Odyle (85 / 370 = the tooltip's Basic 85/840, Charged 370/2000).

use std::collections::BTreeMap;
use std::sync::Mutex;

use super::stream_processor::read_varint;

/// Counter id → (base, charged), the character they are, and whether a list is waiting for its owner: the list on
/// entering the world comes before the self record that names who logged in (packets_20261212_220332: 4 s before).
static COUNTERS: Mutex<(BTreeMap<u32, (i32, i32)>, Option<String>, bool)> = Mutex::new((BTreeMap::new(), None, false));

/// The self record named the character played (stream_processor): a list with no owner yet is its; another name than
/// the owner's with no list in between drops the values, they were the other character's.
pub fn set_owner(name: &str) {
    let name = name.trim();
    let mut s = COUNTERS.lock().unwrap_or_else(|e| e.into_inner());
    if s.1.as_deref().is_some_and(|o| o != name) {
        s.0.clear();
    }
    s.1 = Some(name.to_string());
    s.2 = false;
}

pub fn parse(packet: &[u8]) {
    let len = read_varint(packet, 0);
    if len.length <= 0 {
        return;
    }
    let op = len.length as usize;
    let Some(body) = packet.get(op + 2..) else { return };
    match (packet[op], packet[op + 1]) {
        (0x0B, 0x61) => {
            let n = read_varint(body, 0);
            if n.length <= 0 {
                return;
            }
            let mut at = n.length as usize;
            let mut all = BTreeMap::new();
            for _ in 0..n.value {
                // A record we can't read through keeps the last good list.
                let Some((id, value)) = entry(body, &mut at) else { return };
                all.insert(id, value);
            }
            *COUNTERS.lock().unwrap_or_else(|e| e.into_inner()) = (all, None, true);
        }
        (0x0C, 0x61) if body.first() == Some(&0) => {
            let mut at = 1;
            if let Some((id, value)) = entry(body, &mut at) {
                COUNTERS.lock().unwrap_or_else(|e| e.into_inner()).0.insert(id, value);
            }
        }
        _ => {}
    }
}

fn entry(body: &[u8], at: &mut usize) -> Option<(u32, (i32, i32))> {
    let kind = *body.get(*at)?;
    if kind & !0x0F != 0 {
        return None; // a field we don't know the size of
    }
    let id = u32::from_le_bytes(body.get(*at + 1..*at + 5)?.try_into().ok()?);
    *at += 5;
    for bit in [0x01, 0x02] {
        if kind & bit != 0 {
            body.get(*at..*at + 8)?;
            *at += 8;
        }
    }
    let mut field = |on: bool| -> Option<i32> {
        if !on {
            return Some(0);
        }
        let v = read_varint(body, *at);
        if v.length <= 0 {
            return None;
        }
        *at += v.length as usize;
        Some(v.value)
    };
    let base = field(kind & 0x04 != 0)?;
    let charged = field(kind & 0x08 != 0)?;
    Some((id, (base, charged)))
}

/// The counters with the character they are. None: not named yet, either a fresh list waiting for its self record
/// (`waiting`: they are nobody's yet) or the meter started in game with no list or self record seen.
pub fn owned() -> (Option<String>, BTreeMap<u32, (i32, i32)>, bool) {
    let s = COUNTERS.lock().unwrap_or_else(|e| e.into_inner());
    (s.1.clone(), s.0.clone(), s.2)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(s: &str) -> Vec<u8> {
        let s: String = s.split_whitespace().collect();
        (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
    }

    #[test]
    fn reads_the_list_then_a_change() {
        // Shugo keys 0(+7), Daily Dungeon 0(+10), one with the unknown u64 and nothing else, Odyle 85(+370).
        let list = hex("00 0B 61 04  08 01000000 07  08 65000000 0A  01 09000000 4089800100000000  0C 01879303 55 F202");
        let mut packet = list.clone();
        packet[0] = list.len() as u8; // length varint
        parse(&packet);
        let c = owned().1;
        assert_eq!(c[&1], (0, 7));
        assert_eq!(c[&101], (0, 10));
        assert_eq!(c[&9], (0, 0));
        assert_eq!(c[&60000001], (85, 370));
        // Entering the dungeon (21:47:14.474).
        parse(&hex("09 0C 61 00 08 65000000 09 03"));
        assert_eq!(owned().1[&101], (0, 9));
    }

    /// The real list on entering the world (packets_20261118_235928, 00:02:36.745, out of an LZ4 bundle): 73 counters.
    #[test]
    fn reads_the_real_list_on_entering_the_world() {
        parse(&hex(include_str!("testdata/counters_0b61_20261119_000236.hex").trim()));
        let c = owned().1;
        assert_eq!(c.len(), 73);
        assert_eq!(c[&60000001], (0, 320));
    }

    /// packets_20261202_162614 16:28:55: id 3 with kind 0x03 (two u64) threw the whole list away.
    #[test]
    fn reads_a_list_with_the_second_u64() {
        parse(&hex(include_str!("testdata/counters_0b61_20261202_162855.hex").trim()));
        let c = owned().1;
        assert_eq!(c.len(), 73);
        assert_eq!(c[&1], (8, 6));
        assert!(c.contains_key(&3) && c.contains_key(&101) && c.contains_key(&60000001));
    }

    /// Logging in on an alt: the list comes ~4 s before the self record (packets_20261212_220332: 0B 61 at 23:43:02.902,
    /// 33 36 at 23:43:06.946). The list is the alt's, not the character named before it.
    #[test]
    fn the_list_belongs_to_the_self_record_after_it() {
        set_owner("Main");
        parse(&hex("09 0B 61 01 08 01000000 07"));
        assert_eq!(owned().0, None, "a fresh list has no owner until the self record names it");
        assert!(owned().2);
        set_owner("Alt");
        let (owner, c, waiting) = owned();
        assert!(!waiting);
        assert_eq!(owner.as_deref(), Some("Alt"));
        assert_eq!(c[&1], (0, 7));
        // A zone change: the same character again keeps them, and a change after it is still the alt's.
        set_owner("Alt");
        parse(&hex("09 0C 61 00 08 01000000 06 03"));
        assert_eq!(owned(), (Some("Alt".into()), BTreeMap::from([(1, (0, 6))]), false));
    }

    /// Another character with no list seen for it (missed while the meter was closed): the last one's values are not its.
    #[test]
    fn another_character_without_a_list_starts_empty() {
        parse(&hex("09 0B 61 01 08 01000000 07"));
        set_owner("Main");
        set_owner("Alt");
        assert_eq!(owned(), (Some("Alt".into()), BTreeMap::new(), false));
    }
}

