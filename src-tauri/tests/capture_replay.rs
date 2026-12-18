//! Replays a real packet capture through the parser and asserts the identity /
//! summon-attribution results.
//!
//! The capture is a 5-player party clearing a dungeon. Before the mask-driven
//! identity records and the spawn `parent_key` link went in, this session showed
//! two of the five players as bare `#id` rows and scattered their pets across a
//! dozen more — one player (entity 48) was missing entirely, because the damage
//! parser's `>= 100` resync gate discarded every record they appeared in.
//!
//! The capture path is supplied by A2_REPLAY_CAPTURE; the test skips when unset
//! so it never fails on a machine that does not have the file.

use std::collections::HashMap;
use std::sync::Arc;

use a2tools_dps_meter_lib::capture::packet_accumulator::PacketAccumulator;
use a2tools_dps_meter_lib::capture::stream_processor::StreamProcessor;
use a2tools_dps_meter_lib::combat::data_storage::DataStorage;
use a2tools_dps_meter_lib::combat::dps_calculator::DpsCalculator;
use a2tools_dps_meter_lib::combat::ping_tracker::PingTracker;
use a2tools_dps_meter_lib::i18n::lookup::{NpcLookup, SkillLookup};

/// Replay the capture, stopping at `until` (an ISO-8601 prefix, compared
/// lexicographically). Entity ids are session-scoped and get reissued on every
/// zone change, so "who is entity N" is only a question with an answer within
/// one zone — replaying past the end of the run would assert against the ids the
/// game handed out on the way back to town.
fn replay(path: &str, until: &str) -> Arc<DataStorage> {
    replay_with(path, until, Arc::new(NpcLookup::new()))
}

/// `replay` with the NPC data loaded, for the checks that depend on which codes are bosses.
fn replay_with(path: &str, until: &str, npcs: Arc<NpcLookup>) -> Arc<DataStorage> {
    replay_each(path, until, npcs, |_, _| {})
}

/// `replay_with`, calling `each` with the storage and the capture time after every line.
fn replay_each(path: &str, until: &str, npcs: Arc<NpcLookup>, mut each: impl FnMut(&Arc<DataStorage>, i64)) -> Arc<DataStorage> {
    let storage = Arc::new(DataStorage::new());
    let mut processor = StreamProcessor::new(storage.clone(), Arc::new(SkillLookup::new()), npcs);

    let text = std::fs::read_to_string(path).expect("capture readable");
    let mut streams: HashMap<String, PacketAccumulator> = HashMap::new();

    for line in text.lines() {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.splitn(3, '|');
        let (ts, key, hex) = match (parts.next(), parts.next(), parts.next()) {
            (Some(a), Some(b), Some(c)) => (a, b, c),
            _ => continue,
        };
        if !until.is_empty() && ts >= until {
            break;
        }
        let Some(bytes) = decode_hex(hex) else { continue };
        // The capture's own clock, so the gaps between hits (attempt resets, idle) are the real ones.
        let at = chrono::DateTime::parse_from_rfc3339(ts).ok().map(|t| t.timestamp_millis());
        processor.set_override_timestamp(at);

        let acc = streams
            .entry(key.to_string())
            .or_insert_with(PacketAccumulator::new);
        acc.append(&bytes);
        let consumed = processor.consume_stream(acc.snapshot());
        if consumed > 0 {
            acc.discard_bytes(consumed);
        }
        if let Some(at) = at {
            each(&storage, at);
        }
    }
    storage
}

fn decode_hex(hex: &str) -> Option<Vec<u8>> {
    if !hex.len().is_multiple_of(2) {
        return None;
    }
    (0..hex.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).ok())
        .collect()
}

#[test]
fn resolves_party_identities_and_summon_owners() {
    let Ok(path) = std::env::var("A2_REPLAY_CAPTURE") else {
        eprintln!("A2_REPLAY_CAPTURE unset — skipping");
        return;
    };
    // Cut off just after the run's last damage (18:47:25.95) and before the
    // party leaves the instance at 18:47:42, which reissues everyone's ids.
    let storage = replay(&path, "2026-08-15T18:47:30");

    let nicknames = storage.get_nicknames();
    let by_name: HashMap<&str, i32> = nicknames.iter().map(|(&id, n)| (n.as_str(), id)).collect();

    // Every one of the five party members must resolve to an entity id. Grandine
    // (48) and Misti (4099) are the two that used to stay unnamed: Grandine sits
    // under the old id floor, and Misti is the local player, whose record uses
    // the `33 36` opcode with mask2 = 0x37 rather than the 0x0B/0x37 byte pair
    // the previous self-detail matcher looked for.
    for name in ["Misti", "Grandine", "M7", "九州依然在", "丨Mamepoko丨"] {
        assert!(
            by_name.contains_key(name),
            "party member {name} was not identified; resolved names: {:?}",
            nicknames.values().collect::<Vec<_>>()
        );
    }
    assert_eq!(by_name.get("Misti"), Some(&4099), "Misti entity id");
    assert_eq!(by_name.get("Grandine"), Some(&48), "Grandine entity id");

    // The local player is bound from the `33 36` self record without the user
    // having configured a character name.
    assert_eq!(storage.local_player_id(), Some(4099), "local player");

    // Summons resolve to their owner through the spawn's parent_key, which works
    // even for owners who had not been named when the summon spawned.
    let summons = storage.get_summon_data();
    let mut owned: HashMap<i32, usize> = HashMap::new();
    for &owner in summons.values() {
        *owned.entry(owner).or_default() += 1;
    }
    // The Spiritmaster (Grandine) and the Sorcerer (Misti) are the two classes
    // whose spells spawn damage-dealing entities in this capture.
    assert!(
        owned.get(&48).copied().unwrap_or(0) >= 40,
        "expected Grandine's pets to link to entity 48, got {owned:?}"
    );
    assert!(
        owned.get(&4099).copied().unwrap_or(0) >= 15,
        "expected Misti's spell entities to link to entity 4099, got {owned:?}"
    );

    // Party roster: names, and the combat power shown next to them.
    let party = storage.get_party_members();
    assert_eq!(party.len(), 5, "party roster members: {party:?}");
    let misti = party.get("Misti").expect("Misti in roster");
    assert_eq!(misti.level, 50);
    assert_eq!(misti.gear_score, 6008);
    assert_eq!(misti.combat_power, 833_876);
    assert_eq!(misti.server_id, 2014);
    for (name, member) in &party {
        assert!(
            (100_000..10_000_000).contains(&member.combat_power),
            "{name} combat power out of range: {}",
            member.combat_power
        );
    }
}

/// What the meter actually puts on screen: five named rows, no leftover `#id`
/// rows for the pets, and a combat power on every one of them.
#[test]
fn meter_rows_are_all_named_with_combat_power() {
    let Ok(path) = std::env::var("A2_REPLAY_CAPTURE") else {
        eprintln!("A2_REPLAY_CAPTURE unset — skipping");
        return;
    };
    let storage = replay(&path, "2026-08-15T18:47:30");

    let mut calc = DpsCalculator::new(
        storage.clone(),
        Arc::new(SkillLookup::new()),
        Arc::new(NpcLookup::new()),
        Arc::new(PingTracker::new()),
    );
    calc.set_target_selection_mode("allTargets");
    let dps = calc.get_dps();

    let mut rows: Vec<_> = dps.map.iter().map(|(&id, d)| (id, d)).collect();
    rows.sort_by(|a, b| b.1.amount.total_cmp(&a.1.amount));

    println!("battle_time={}ms  rows={}", dps.battle_time, rows.len());
    for (id, d) in &rows {
        println!(
            "  #{id:<7} {:<16} {:<14} dmg={:>12.0}  {:>5.1}%  cp={}",
            d.nickname, d.job, d.amount, d.damage_contribution, d.combat_power
        );
    }

    // Anything the parser could not name shows up as a bare id — that is exactly
    // the failure this capture was reported for, so no row may be in that state.
    let unnamed: Vec<_> = rows
        .iter()
        .filter(|(id, d)| d.nickname == id.to_string() || d.nickname.is_empty())
        .collect();
    assert!(unnamed.is_empty(), "unnamed rows on the meter: {unnamed:?}");

    let named: Vec<&str> = rows.iter().map(|(_, d)| d.nickname.as_str()).collect();
    for name in ["Misti", "Grandine", "M7", "九州依然在", "丨Mamepoko丨"] {
        assert!(named.contains(&name), "{name} missing from meter rows: {named:?}");
    }
    assert_eq!(rows.len(), 5, "expected exactly the five party members: {named:?}");

    for (id, d) in &rows {
        assert!(
            d.combat_power > 0,
            "row #{id} ({}) has no combat power",
            d.nickname
        );
    }
}

/// A Cleric's Divine Aura entities are created without any spawn packet, so the
/// `parent_key` link cannot fire. They must still collapse onto the Cleric — who
/// in this capture is himself unnamed, hence a pure id-to-id attribution.
#[test]
fn divine_auras_collapse_onto_an_unnamed_cleric() {
    let Ok(path) = std::env::var("A2_REPLAY_AURA_CAPTURE") else {
        eprintln!("A2_REPLAY_AURA_CAPTURE unset — skipping");
        return;
    };
    let storage = replay(&path, "");
    let mut calc = DpsCalculator::new(
        storage.clone(),
        Arc::new(SkillLookup::new()),
        Arc::new(NpcLookup::new()),
        Arc::new(PingTracker::new()),
    );
    calc.set_target_selection_mode("allTargets");
    let dps = calc.get_dps();

    let mut rows: Vec<_> = dps.map.iter().map(|(&id, d)| (id, d)).collect();
    rows.sort_by(|a, b| b.1.amount.total_cmp(&a.1.amount));
    for (id, d) in &rows {
        println!("  #{id:<7} {:<12} dmg={:>10.0}", d.job, d.amount);
    }
    let ids: Vec<i32> = rows.iter().map(|(id, _)| *id).collect();
    for aura in [31168, 21357, 31307, 37274] {
        assert!(!ids.contains(&aura), "aura #{aura} still has its own row: {ids:?}");
    }
    assert!(ids.contains(&5492), "the Cleric (5492) should be a row: {ids:?}");
}

/// The Ludra capture (A2_LUDRA_CAPTURE) with the English NPC data, or None to skip.
fn ludra_capture() -> Option<(String, Arc<NpcLookup>)> {
    let Ok(path) = std::env::var("A2_LUDRA_CAPTURE") else {
        eprintln!("A2_LUDRA_CAPTURE unset — skipping");
        return None;
    };
    let npcs = Arc::new(NpcLookup::new());
    npcs.load_from_json(&std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/data/i18n/npcs/en.json")).unwrap());
    Some((path, npcs))
}

/// Ludra (Sanctuary, Easy, map 600081), 12-12: the first boss 2301030 (85.6 M HP) dies at 22:21:38, the first
/// Ludra 2301038 (194.5 M HP, entity 17565) spawns at 22:21:54 and is pulled at 22:24:43. Neither code was in the
/// NPC data, so both fights were saved as plain PVE; the boss's live HP, above 100 M, was dropped as a misparse.
#[test]
fn ludra_easy_bosses_are_bosses_with_their_live_hp() {
    let Some((path, npcs)) = ludra_capture() else { return };
    // Its spawn (22:21:54) is a live reading: full.
    let fresh = replay_with(&path, "2026-12-12T22:22:00", npcs.clone());
    assert_eq!(fresh.get_mob_current_hp(17565), Some(194_512_500));
    // Two and a half minutes into the first pull: the boss is near 65 %, about 126 M.
    let storage = replay_with(&path, "2026-12-12T22:27:15", npcs);

    let mobs = storage.get_mob_data();
    const RAHU: i32 = 24272;
    const LUDRA: i32 = 17565;
    assert_eq!(mobs.get(&RAHU), Some(&2301030));
    assert_eq!(mobs.get(&LUDRA), Some(&2301038));
    assert!(storage.is_boss(RAHU), "the first boss is a boss");
    assert!(storage.is_boss(LUDRA), "Ludra is a boss");
    assert_eq!(storage.get_mob_hp(LUDRA), Some(194_512_500), "max HP from the spawn");
    let cur = storage.get_mob_current_hp(LUDRA).expect("live HP of Ludra");
    assert!((100_000_000..194_512_500).contains(&cur), "live HP above 100 M kept: {cur}");
}

/// The same capture to the end of the last pull: 22-89 deaths and resurrections per pull must not split a Ludra
/// pull into attempts (a wipe despawns the boss and the next pull is a new entity). Before the live-HP check, 6 pulls of
/// 8 split in two at Purple Bolt (3:20-3:35), where you die and nobody can hit the boss for 20 s.
#[test]
fn ludra_easy_deaths_inside_a_pull_do_not_split_it() {
    let Some((path, npcs)) = ludra_capture() else { return };
    let storage = replay_with(&path, "2026-12-12T23:42:31", npcs);
    let mobs = storage.get_mob_data();
    // Any boss (an id reused for another NPC would hide a split behind the code read at the end): the one reset is the
    // wipe on Rahu at 22:11:28, back from 83 % to full with nobody hitting it.
    let split: Vec<i32> = storage.take_wiped_attempts().into_iter().map(|(td, _)| td.target_id).collect();
    assert_eq!(split, [24272], "boss pulls split other than Rahu's wipe");
    // The saved fights: Rahu a kill, every Ludra a wipe (its `42 36` despawn is no death).
    assert!(storage.is_entity_dead(24272), "Rahu died at 22:21:38");
    let dead_ludra: Vec<i32> = mobs.iter().filter(|e| *e.1 == 2301038 && storage.is_entity_dead(*e.0)).map(|e| *e.0).collect();
    assert!(dead_ludra.is_empty(), "no pull killed Ludra: {dead_ludra:?}");
}

fn capture_ms(ts: &str) -> i64 {
    chrono::DateTime::parse_from_rfc3339(ts).unwrap().timestamp_millis()
}

/// The spatial replay's tracks of the entities between two capture times.
fn window_tracks(storage: &DataStorage, ids: &[i32], from: &str, to: &str) -> Vec<(i32, Vec<a2tools_dps_meter_lib::combat::data_storage::TrackPoint>)> {
    let ids: std::collections::HashSet<i32> = ids.iter().copied().collect();
    storage.tracks_between(&ids, capture_ms(from), capture_ms(to))
}

/// Ludra P8 (23:32:21-23:42:29, boss 23701): every player of the ten and the boss have a track from the pull's first
/// second, inside the 60 m arena; the boss teleports to its edges (21 `3c 37` in the pull) and is placed by the casts on it.
#[test]
fn ludra_pull_tracks_every_player_and_the_boss() {
    let Some((path, npcs)) = ludra_capture() else { return };
    let storage = replay_with(&path, "2026-12-12T23:42:31", npcs);
    const BOSS: i32 = 23701;
    let players = [1238, 2243, 10192, 9173, 15029, 1446, 13319, 431, 1798, 5507];
    let mut ids = players.to_vec();
    ids.push(BOSS);
    let (from, to) = ("2026-12-12T23:32:21.379+01:00", "2026-12-12T23:42:29.609+01:00");
    let tracks = window_tracks(&storage, &ids, from, to);
    let start = capture_ms(from);
    let mut size = 0;
    for (id, pts) in &tracks {
        let inside = pts.iter().filter(|p| (-3_200..=3_200).contains(&p.x) && (-23_650..=-17_250).contains(&p.y)).count();
        let jumps = pts.iter().filter(|p| p.jump).count();
        size += pts.len() * 18;
        eprintln!("{id}: {} points, first at +{} ms, {} in the arena, {jumps} jumps", pts.len(), pts[0].t - start, inside);
        assert!(inside * 100 >= pts.len() * 97, "{id}: {inside} of {} points in the arena", pts.len());
    }
    eprintln!("track JSON about {} KB", size / 1024);
    let found: Vec<i32> = tracks.iter().map(|t| t.0).collect();
    for id in &ids {
        assert!(found.contains(id), "no track for {id}: {found:?}");
    }
    // All placed from the start (the window opens with where each stood); the boss stands in the middle between its
    // teleports, so only the players walk enough for hundreds of points.
    for (id, pts) in &tracks {
        assert_eq!(pts[0].t, start, "{id} not placed at the start");
        assert!(*id == BOSS || pts.len() >= 300, "{id}: {} points", pts.len());
    }
    let boss = &tracks.iter().find(|t| t.0 == BOSS).unwrap().1;
    let edges = boss.iter().filter(|p| p.jump && (p.x.abs() > 2_500 || (p.y + 20_450).abs() > 2_500)).count();
    assert!(edges >= 10, "boss teleports to the edges: {edges}");
}

/// Rahu (5 players, wipe at 22:11:28, kill at 22:21:38, entity 24272): the same parser on another room, no Ludra constant.
/// The other five fought Ketu (2301031) elsewhere at the same time: none of its fight is in this capture.
#[test]
fn rahu_pull_tracks_its_players_and_the_boss() {
    let Some((path, npcs)) = ludra_capture() else { return };
    let storage = replay_with(&path, "2026-12-12T22:21:40", npcs);
    const RAHU: i32 = 24272;
    let known: Vec<i32> = storage.get_known_player_ids().into_iter().collect();
    let mut ids = known.clone();
    ids.push(RAHU);
    ids.extend(storage.local_player_id().map(|l| l as i32));
    let tracks = window_tracks(&storage, &ids, "2026-12-12T22:15:00+01:00", "2026-12-12T22:21:38+01:00");
    for (id, pts) in &tracks {
        let (xs, ys): (Vec<i32>, Vec<i32>) = pts.iter().map(|p| (p.x, p.y)).unzip();
        eprintln!("{id}: {} points, x {}..{}, y {}..{}", pts.len(), xs.iter().min().unwrap(), xs.iter().max().unwrap(), ys.iter().min().unwrap(), ys.iter().max().unwrap());
    }
    let boss = tracks.iter().find(|t| t.0 == RAHU).expect("Rahu's track");
    assert!(boss.1.len() >= 50, "Rahu: {} points", boss.1.len());
    let busy = tracks.iter().filter(|t| t.0 != RAHU && t.1.len() >= 100).count();
    assert!(busy >= 4, "players with a real track: {busy}");
    eprintln!("Ketu (2301031) in the capture: {}", storage.get_mob_data().values().any(|&c| c == 2301031));
}

/// Ludra P4 (boss 30163, 22:50:47-23:00:55): a second Sorcerer joined, and Shaxs's (15029) Bittercold Wind objects
/// (2920655, spawn kind 0x1F, caster after `07 02 06`) stood as 43-47 bare-id rows. Every one links to him.
#[test]
fn ludra_sorcerer_wind_objects_link_to_their_caster() {
    let Some((path, npcs)) = ludra_capture() else { return };
    let storage = replay_with(&path, "2026-12-12T23:00:55", npcs);
    let summons = storage.get_summon_data();
    let winds: Vec<i32> = storage.get_mob_data().into_iter().filter(|e| e.1 == 2920655).map(|e| e.0).collect();
    let linked = winds.iter().filter(|id| summons.get(id) == Some(&15029)).count();
    assert!(winds.len() >= 140 && linked + 3 >= winds.len(), "{linked} of {} winds linked to Shaxs", winds.len());
}

/// Ludra P8 (boss 23701, 23:32:21-23:42:29): the replay's scene holds the boss's announced casts, its turns, the Eye Mark
/// markers, the orbs and the Colours teams; the alerts come at their lead before each hit, the enrage a minute before
/// 10:00 from the pull.
#[test]
fn ludra_pull_scene_and_alerts() {
    let Some((path, npcs)) = ludra_capture() else { return };
    let (from, to) = (capture_ms("2026-12-12T23:32:21.379+01:00"), capture_ms("2026-12-12T23:42:29.609+01:00"));
    let mut alerts: Vec<(i64, String, i64)> = Vec::new();
    let storage = replay_each(&path, "2026-12-12T23:42:31", npcs, |s, now| {
        alerts.extend(s.take_mech_alerts(now).into_iter().map(|a| (now, a.id, a.impact)));
    });
    let scene = storage.fight_scene(23701, from, to + 5_000).expect("P8 scene");
    let boss_casts = scene.casts.iter().filter(|c| c[1] == 23701).count();
    eprintln!("casts {} (boss {boss_casts}), turns {}, marks {}, objects {}, teams {}",
        scene.casts.len(), scene.headings.len(), scene.marks.len(), scene.objects.len(), scene.teams.len());
    assert!(boss_casts >= 80, "boss casts {boss_casts}");
    assert!(scene.headings.len() >= 20, "turns {}", scene.headings.len());
    assert!(scene.marks.iter().filter(|m| m[1] == 1803220 || m[1] == 1803225).count() >= 20, "Eye Mark markers");
    let orbs = scene.objects.iter().filter(|o| (2920752..=2920755).contains(&o[2])).count();
    assert!(orbs >= 40, "orbs {orbs}");
    let out: Vec<&[i32; 6]> = scene.objects.iter().filter(|o| !((-4_500..=4_500).contains(&o[3]) && (-25_000..=-15_900).contains(&o[4]))).collect();
    assert!(out.is_empty(), "objects out of the arena: {out:?}");
    // Both Bingos' tiles: 35 + 1 safe each on the 6 m grid, and the lightning's landings that show them.
    let tiles: Vec<&[i32; 6]> = scene.objects.iter().filter(|o| o[2] == 2920771 || o[2] == 2920772).collect();
    assert_eq!((tiles.len(), tiles.iter().filter(|o| o[2] == 2920771).count()), (72, 2), "Bingo tiles");
    assert!(tiles.iter().all(|o| (o[3] + 1_500) % 600 == 0 && (o[4] + 20_450 + 1_500) % 600 == 0), "tile centres 6 m apart");
    assert_eq!(scene.marks.iter().filter(|m| m[1] == 1803012).count(), 10, "lightning landings");
    let teams: std::collections::HashSet<i32> = scene.teams.iter().map(|e| e[1]).collect();
    assert!(teams.len() >= 9, "players in a Colours team: {teams:?}");
    // The boss's HP read from the game falls over the pull; the players' hits taken carry their skill.
    let hp = &scene.boss_hp;
    eprintln!("boss HP readings {}, first {:?}, last {:?}; hits taken {}, JSON {} KB", hp.len(), hp.first(), hp.last(),
        scene.taken.len(), serde_json::to_string(&scene).map_or(0, |j| j.len() / 1024));
    assert!(hp.len() >= 100 && hp.last().unwrap()[1] < hp.first().unwrap()[1], "boss HP readings");
    assert!(scene.taken.len() >= 300 && scene.taken.iter().all(|h| h[2] >= 0 && h[3] > 0), "hits taken");
    let p8: Vec<&(i64, String, i64)> = alerts.iter().filter(|a| a.0 >= from && a.0 <= to).collect();
    for a in &p8 {
        eprintln!("+{:>6.1} s {:<10} lands +{:.1} s", (a.0 - from) as f64 / 1e3, a.1, (a.2 - from) as f64 / 1e3);
    }
    // Shown `lead` before the hit, or at once when the cast is shorter.
    assert!(p8.iter().all(|a| a.2 - a.0 <= 10_000 || a.1 == "enrage"), "an alert too early");
    let enrage: Vec<i64> = p8.iter().filter(|a| a.1 == "enrage").map(|a| a.0 - from).collect();
    assert!(enrage.len() == 1 && (539_000..=543_000).contains(&enrage[0]), "enrage at {enrage:?}");
    for id in ["bingo1", "bingo2", "orbs", "eye", "breath", "colours"] {
        assert!(p8.iter().any(|a| a.1 == id), "no {id} alert");
    }
    // Nothing from the short spawns at 23:42:31 / :36 or after the wipe.
    assert!(!alerts.iter().any(|a| a.0 > to + 2_000), "alerts after the wipe");
}


/// A boss fight's hits taken are its own: each player's damage taken in the record is the sum of the fight's `scene.taken`.
/// Before, a mob's hit went to the first target in the HashMap holding the player and the record summed every target of
/// the session: Ludra 18521 (23:27:20) had Хелл at 5.55 M taken (his whole evening), Rahu's second pull (22:10:04) zero.
#[test]
fn boss_records_hits_taken_are_the_fights_own() {
    let Some((path, npcs)) = ludra_capture() else { return };
    let checks = [("auto_24272_1797109804948", capture_ms("2026-12-12T22:11:45+01:00")), ("auto_18521_1797114440627", capture_ms("2026-12-12T23:31:15+01:00"))];
    let mut records = HashMap::new();
    let mut calc: Option<DpsCalculator> = None;
    replay_each(&path, "2026-12-12T23:31:16", npcs.clone(), |s, now| {
        let calc = calc.get_or_insert_with(|| DpsCalculator::new(s.clone(), Arc::new(SkillLookup::new()), npcs.clone(), Arc::new(PingTracker::new())));
        if checks.iter().any(|(id, at)| now >= *at && !records.contains_key(*id)) {
            for r in calc.snapshot_boss_fights_force() {
                records.entry(r.id.clone()).or_insert(r);
            }
        }
    });
    for (id, _) in checks {
        let r = records.get(id).unwrap_or_else(|| panic!("no record {id}"));
        let taken = &r.scene.as_ref().expect("scene").taken;
        for a in &r.actors {
            let rows: Vec<_> = taken.iter().filter(|h| h[1] == a.actor_id).collect();
            eprintln!("{id} {:<12} taken {:>9} in {:>3} hits", a.nickname, a.damage_received, a.hits_received);
            assert_eq!(a.damage_received, rows.iter().map(|h| h[2] as i64).sum::<i64>(), "{id} {}", a.nickname);
            assert_eq!(a.hits_received as usize, rows.len(), "{id} {}", a.nickname);
        }
        assert!(r.actors.iter().all(|a| a.damage_received > 0), "{id}: a player with no hits taken");
    }
    let hell = records["auto_18521_1797114440627"].actors.iter().find(|a| a.nickname == "Хелл").unwrap();
    assert!((150_000..=170_000).contains(&hell.damage_received), "Хелл on 18521: {}", hell.damage_received);
}

/// A capture named by `var` with the English NPC data, or None to skip.
fn capture(var: &str) -> Option<(String, Arc<NpcLookup>)> {
    let Ok(path) = std::env::var(var) else {
        eprintln!("{var} unset — skipping");
        return None;
    };
    let npcs = Arc::new(NpcLookup::new());
    npcs.load_from_json(&std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/data/i18n/npcs/en.json")).unwrap());
    Some((path, npcs))
}

/// Vakron (Conquest Normal, 14-12, A2_VAKRON_CAPTURE): one fight 14:34:59-14:37:16 on entity 21607, its thorn vines
/// (2920367, a boss in the NPC data) no fight of their own; the scene holds the vines and the roots.
#[test]
fn vakron_scene_holds_its_vines_and_roots() {
    let Some((path, npcs)) = capture("A2_VAKRON_CAPTURE") else { return };
    let storage = replay_with(&path, "2026-12-14T14:37:30", npcs);
    let scene = storage.fight_scene(21607, capture_ms("2026-12-14T14:34:59+01:00"), capture_ms("2026-12-14T14:37:17+01:00")).expect("Vakron's scene");
    let count = |codes: &[i32]| scene.objects.iter().filter(|o| codes.contains(&o[2])).count();
    assert_eq!(count(&[2920367]), 11, "vines");
    assert_eq!(count(&[2920463, 2920619]), 4, "roots");
    assert_eq!(scene.marks.iter().filter(|m| m[1] == 1604360).count(), 4, "falling rocks");
}

/// Ultimate Berk (Krao Cave Hard, 14-12, A2_BERK_CAPTURE): the scene holds the pillar rain (33 markers every 4 s), the
/// four rocks twice (one back once more) and the four snipers twice.
#[test]
fn berk_scene_holds_its_pillars_rocks_and_snipers() {
    let Some((path, npcs)) = capture("A2_BERK_CAPTURE") else { return };
    let storage = replay_with(&path, "2026-12-14T18:32:45", npcs);
    let scene = storage.fight_scene(27954, capture_ms("2026-12-14T18:30:14+01:00"), capture_ms("2026-12-14T18:32:41+01:00")).expect("Berk's scene");
    let count = |codes: &[i32]| scene.objects.iter().filter(|o| codes.contains(&o[2])).count();
    assert!(scene.marks.iter().filter(|m| m[1] == 1800142).count() >= 500, "pillars");
    // The odd rock (2920906) of the first four goes at 18:30:39 and stands up again at :43.
    assert_eq!(count(&[2920924, 2920906]), 9, "rocks");
    assert_eq!(count(&[2920922]), 8, "snipers");
}

/// The three Conquest Normal bosses of A2_VAKRON_CAPTURE die with a `42 36` flag 3 0.4-4 s after their last hit (Vakron
/// 21607: last hit 14:37:16.026, death 14:37:16.402). The auto-save, 10 s after the last hit, saves them as kills.
#[test]
fn vakron_capture_bosses_are_saved_as_kills() {
    let Some((path, npcs)) = capture("A2_VAKRON_CAPTURE") else { return };
    let storage = replay_with(&path, "2026-12-14T14:37:30", npcs.clone());
    let mut calc = DpsCalculator::new(storage, Arc::new(SkillLookup::new()), npcs, Arc::new(PingTracker::new()));
    let mut kills: Vec<_> = calc.snapshot_boss_fights().into_iter().filter(|r| r.mode == "boss").map(|r| (r.target_id, r.killed)).collect();
    kills.sort();
    assert_eq!(kills, [(16901, Some(true)), (21607, Some(true)), (22636, Some(true))], "Tiere, Vakron, Thamon");
}

/// Ferocious Horn Nuakum (Ferocious Horn Den Hard, 14-12, A2_FEROCIOUS_CAPTURE): the kill 20:28:42-20:31:10 on entity
/// 28750. The scene holds the boss's 25 announced casts but the two called off, with their cast time and its turns, what the replay draws its
/// areas from (bossMechanics.json 2320910): the first at +1.4 s, 1802100 in 850 ms; 1802110 (disc and two rings) four times.
#[test]
fn ferocious_horn_scene_holds_the_boss_casts() {
    let Some((path, npcs)) = capture("A2_FEROCIOUS_CAPTURE") else { return };
    let storage = replay_with(&path, "2026-12-14T20:31:20", npcs);
    let scene = storage.fight_scene(28750, capture_ms("2026-12-14T20:28:42+01:00"), capture_ms("2026-12-14T20:31:10+01:00")).expect("Nuakum's scene");
    let boss: Vec<&[i32; 5]> = scene.casts.iter().filter(|c| c[1] == 28750).collect();
    assert_eq!(boss.len(), 23, "boss casts (25 announced, two called off)");
    assert!(scene.headings.len() >= 40, "turns {}", scene.headings.len());
    assert_eq!((boss[0][2], boss[0][3]), (1802100, 850), "first cast");
    assert!((1_300..=1_500).contains(&boss[0][0]), "first cast at {} ms", boss[0][0]);
    assert_eq!(boss.iter().filter(|c| c[2] == 1802110 && c[3] == 850).count(), 4, "1802110");
}

/// Normal Rahu (2301006, 16-12, A2_RAHU_NM_CAPTURE): the capture starts with the boss already up (entity 141647, no spawn
/// record), so it is named here as the meter running before the instance would have. 20 wipes, then the kill 23:01:20-23:06:14.
/// The kill's scene holds the bomb on its holders (Abyss Corrosion 1802710, passed on with 1802715, 20 s each), the
/// puddles of the bombs lost (2920725, named for who dropped them), the edge puddles, the players' rings and the wheel's fans.
#[test]
fn rahu_normal_scene_holds_the_bomb_and_its_puddles() {
    let Some((path, npcs)) = capture("A2_RAHU_NM_CAPTURE") else { return };
    const RAHU: i32 = 141647;
    let mut alerts: Vec<String> = Vec::new();
    let mut named = false;
    let storage = replay_each(&path, "2026-12-16T23:06:20", npcs, |s, now| {
        if !named {
            s.append_mob(RAHU, 2301006);
            s.register_boss(RAHU);
            named = true;
        }
        alerts.extend(s.take_mech_alerts(now).into_iter().map(|a| a.id));
    });
    let (from, to) = (1_797_458_480_123, 1_797_458_480_123 + 293_999);
    let scene = storage.fight_scene(RAHU, from, to).expect("the kill's scene");
    let count = |code: i32| scene.objects.iter().filter(|o| o[2] == code).count();
    eprintln!("debuffs {:?}", scene.debuffs);
    assert_eq!(scene.debuffs.len(), 5, "bombs");
    assert!(scene.debuffs.iter().all(|d| [1802710, 1802715].contains(&d[2]) && d[3] == 20_000), "20 s bombs");
    assert_eq!(count(2920725), 2, "bomb puddles");
    assert_eq!((count(2920718), count(2920717), count(2920723)), (45, 13, 8), "edge puddles, rings, fans");
    eprintln!("eye helpers {}, predators {}, halos {}, predator puddles {}", count(2920720), count(2920732), count(2920733), count(2920817));
    assert_eq!((count(2920732), count(2920733), count(2920817)), (4, 4, 1), "Time of Predation's four predators and their halos, one left alive");
    assert!(count(2920720) > 0, "the Eye's helper, where its lane starts");
    let casts = |code: i32| scene.casts.iter().filter(|c| c[2] == code).count();
    eprintln!("executions kept as casts: 1802690 {}, 1802780 {}, 1802790 {}", casts(1802690), casts(1802780), casts(1802790));
    assert!(casts(1802690) > 0 && casts(1802780) > 0 && casts(1802790) > 0, "the attacks with no announce, from their execution");
    assert!(alerts.iter().filter(|a| *a == "bomb").count() >= 100, "bomb alerts {}", alerts.len());
}

/// Normal Ludra (2301014, 16-12, A2_LUDRA_NM_CAPTURE): since that day's update a `41 36` spawn's mask is 4 bytes, not 2.
/// The objects of its longest pull (entity 36007, 23:22:51-23:27:00) are kept all the same: orbs, the Bingo tiles.
#[test]
fn ludra_normal_objects_after_the_spawn_layout_change() {
    let Some((path, npcs)) = capture("A2_LUDRA_NM_CAPTURE") else { return };
    let storage = replay_with(&path, "2026-12-16T23:27:10", npcs);
    let from = 1_797_459_771_926;
    let scene = storage.fight_scene(36007, from, from + 249_484).expect("the pull's scene");
    let count = |code: i32| scene.objects.iter().filter(|o| o[2] == code).count();
    assert_eq!((count(2920752), count(2920772)), (24, 35), "orbs, Bingo tiles");
    let casts = |code: i32| scene.casts.iter().filter(|c| c[2] == code).count();
    eprintln!("called off kept: {:?}; aimed cleave 1803050 {}, wave paws 2920760 {}", [1803270, 1803271, 1803300, 1803350].map(casts), casts(1803050), count(2920760));
    assert_eq!([1803270, 1803271, 1803300, 1803350].map(casts), [0; 4], "casts only ever called off at the pull's end: no area");
    assert!(casts(1803050) > 0, "the aimed cleave, from its execution");
    eprintln!("laser wall pieces {}", count(2920676));
    assert!(count(2920676) >= 14, "Zikel's laser walls, 14 pieces each");
}

/// Normal Ludra's longest pull (A2_LUDRA_NM_CAPTURE, boss 36007, 23:22:51-23:27:00): ten players, two Spiritmasters (Kelsa,
/// HX386). The meter shows the ten of them and nothing else: no summon, spirit or placed object as a row of its own.
#[test]
fn ludra_normal_meter_rows_are_the_ten_players() {
    let Some((path, npcs)) = capture("A2_LUDRA_NM_CAPTURE") else { return };
    let storage = replay_with(&path, "2026-12-16T23:26:00", npcs.clone());
    let mut calc = DpsCalculator::new(storage, Arc::new(SkillLookup::new()), npcs, Arc::new(PingTracker::new()));
    calc.set_target_selection_mode("allTargets");
    let dps = calc.get_dps();
    let mut rows: Vec<_> = dps.map.iter().map(|(&id, d)| (id, d.nickname.clone(), d.job.clone(), d.amount as i64)).collect();
    rows.sort_by_key(|r| -r.3);
    for r in &rows {
        eprintln!("{r:?}");
    }
    let unnamed: Vec<_> = rows.iter().filter(|r| r.1 == r.0.to_string() || r.1.is_empty()).collect();
    assert!(unnamed.is_empty(), "{} unnamed rows", unnamed.len());
    assert_eq!(rows.len(), 10);
}

/// The same pull saved to the history: the record's rows are the meter's ten players with the meter's damage (every
/// spirit of the two Spiritmasters on its owner, by power scalar), and no skill of the details belongs to an actor
/// outside them (a spirit whose spawn never came was a row of its own).
#[test]
fn ludra_normal_record_rows_are_the_meters() {
    let Some((path, npcs)) = capture("A2_LUDRA_NM_CAPTURE") else { return };
    let storage = replay_with(&path, "2026-12-16T23:27:10", npcs.clone());
    let mut calc = DpsCalculator::new(storage, Arc::new(SkillLookup::new()), npcs, Arc::new(PingTracker::new()));
    calc.set_target_selection_mode("bossTargets");
    let dps = calc.get_dps();
    assert_eq!(dps.target_id, 36007);
    let mut meter: Vec<_> = dps.map.iter().map(|(&id, d)| (id, d.amount as i64)).collect();
    meter.sort();

    let records = calc.snapshot_boss_fights_force();
    let record = records.iter().find(|r| r.target_id == 36007).expect("record of boss 36007");
    let mut rows: Vec<_> = record.actors.iter()
        .map(|a| (a.actor_id, record.details.skills.iter().filter(|s| s.actor_id == a.actor_id).map(|s| s.dmg as i64).sum::<i64>()))
        .collect();
    rows.sort();
    let kept: i64 = rows.iter().map(|r| r.1).sum();
    eprintln!("record {rows:?}\nmeter  {meter:?}\nleft out: {}", record.total_damage as i64 - kept);
    assert!(record.actors.iter().all(|a| a.nickname != a.actor_id.to_string() && !a.nickname.is_empty()), "an unnamed row");
    let ids: std::collections::HashSet<i32> = rows.iter().map(|r| r.0).collect();
    assert!(record.details.skills.iter().all(|s| ids.contains(&s.actor_id)), "skills of an actor without a row");
    assert_eq!(rows, meter);
}

/// A Brawler's session (A2_BRAWLER_CAPTURE, 18-12, Triina): every 19xxxxxx skill she used names the Brawler (권성), her
/// combo and its [Rampage] forms included, and the meter shows her row as a Brawler.
#[test]
fn a_brawler_is_recognised_from_her_skills() {
    let Some((path, npcs)) = capture("A2_BRAWLER_CAPTURE") else { return };
    let storage = replay_with(&path, "2026-12-18T23:59:59", npcs.clone());
    let me = storage.local_character_name().expect("the local player");
    let names = storage.get_nicknames();
    let mut brawlers = std::collections::BTreeSet::new();
    for td in storage.get_combat_snapshot().values() {
        for (&actor, ad) in &td.actors {
            if ad.skills.keys().any(|&(code, _)| code / 1_000_000 == 19) {
                assert_eq!(ad.job.map(|j| j.class_name()), Some("권성"), "actor {actor}");
                brawlers.insert(actor);
            }
        }
    }
    assert!(brawlers.iter().any(|a| names.get(a) == Some(&me)), "{me} is the Brawler");
    let mut calc = DpsCalculator::new(storage, Arc::new(SkillLookup::new()), npcs, Arc::new(PingTracker::new()));
    calc.set_target_selection_mode("allTargets");
    let dps = calc.get_dps();
    assert!(dps.map.values().any(|d| d.nickname == me && d.job == "권성" && d.amount > 0.0), "her meter row");
}
