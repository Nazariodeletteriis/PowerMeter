//! What a boss fight shows on the ground, for the spatial replay, and the mechanic alerts, both driven by
//! `src/data/bossMechanics.json` (per boss NPC code: which casts start a mechanic, when it lands, how early to warn).
//!
//! Read from the client's records (layouts measured on packets_20261212_220332, Ludra Easy):
//! - `09 38 <caster> <flag> <skill u32> 01 02 <target> <heading f32> <x y z> <cast ms varint> ...`: a cast announced
//!   before it starts, its cast time in ms; the heading is the caster's facing in degrees, atan2 of south and east;
//! - `0c 38 <caster> 00 00 <skill u32>`: a cast called off before it ran (its area never comes);
//! - `02 38 <caster> 00 <skill u32> <seq> <flag> <target> <heading f32> <x y z>`: a cast starting; on the boss, its facing,
//!   and the cast of a skill with no announce (rows with `start`);
//! - `48 38 <caster> <skill u32> <seq> 02 <5 bytes> <x y z> <heading f32> <ms to the hit u16>`: a ground marker;
//! - `41 36 <ent> <mask> <gate> [<len> <name>] <code u32> 00 02 <x y z> <heading f32>`: a mechanic object, told by its code
//!   (kinds 0x14 / 0x1C / 0x1F, 0x04 for a floor grid's tiles); `42 36 <ent>` it goes;
//! - `2a 38 <target> <2 bytes> <seq> <4 bytes> <ms i64> <expiry i64> <caster> 01 <skill u32>`: an effect put on the target for
//!   `ms` (Rahu's bomb, packets_20261216_215449, Normal).

use std::collections::{HashMap, VecDeque};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::entity::fight_record::FightScene;

/// Older than this, gone: a fight is saved while it runs and a few seconds after.
const KEEP_MS: i64 = 20 * 60_000;
/// Two 09 38 of the same mechanic closer than this are one cast (a skill announced twice).
const SAME_CAST_MS: i64 = 3_000;
/// The boss's HP is kept once per this step: the last reading in a step stands for it.
const HP_STEP_MS: i64 = 250;

#[derive(Deserialize)]
struct Table {
    bosses: HashMap<String, BossDef>,
    /// A boss drawn with another's rows (the Normal bosses of Ludra's Sanctuary cast the Easy ones' skills).
    #[serde(default)]
    alias: HashMap<String, i32>,
    teams: Teams,
}

#[derive(Deserialize)]
struct BossDef {
    #[serde(default)]
    enrage: Option<Enrage>,
    skills: Vec<SkillDef>,
    /// Rows the replay draws without an alert: their objects are recorded all the same.
    #[serde(default)]
    draw: Vec<SkillDef>,
}

#[derive(Deserialize)]
struct Enrage {
    ms: i64,
    lead: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SkillDef {
    id: String,
    codes: Vec<i32>,
    impact_ms: i64,
    lead: i64,
    lethal: bool,
    #[serde(default)]
    objects: Vec<i32>,
    /// Its cast lands where it aims (the cast's x y, not its caster's): kept as a ground marker until the hit.
    #[serde(default)]
    aimed: bool,
    /// Its codes are an effect put on a player (`2a 38`), kept with its duration: the alert comes at its end.
    #[serde(default)]
    debuff: bool,
    /// Its skill has no announce (`09 38`): the boss's execution (`02 38`) is kept as its cast.
    #[serde(default)]
    start: bool,
}

#[derive(Deserialize)]
struct Teams {
    red: i32,
    blue: i32,
}

fn table() -> &'static Table {
    static TABLE: OnceLock<Table> = OnceLock::new();
    TABLE.get_or_init(|| serde_json::from_str(include_str!("../../../src/data/bossMechanics.json")).expect("bossMechanics.json"))
}

fn boss_def(code: i32) -> Option<&'static BossDef> {
    let t = table();
    let code = t.alias.get(&code.to_string()).copied().unwrap_or(code);
    t.bosses.get(&code.to_string())
}

/// A mechanic object's code is one the table draws.
pub fn is_mechanic_object(code: i32) -> bool {
    table().bosses.values().flat_map(|b| b.skills.iter().chain(&b.draw)).any(|s| s.objects.contains(&code))
}

/// A cast that lands where it aims (a row with `aimed`), whoever casts it.
fn is_aimed(skill: i32) -> bool {
    table().bosses.values().flat_map(|b| b.skills.iter().chain(&b.draw)).any(|s| s.aimed && s.codes.contains(&skill))
}

/// A skill a row draws from the boss's execution (a row with `start`): it has no announce.
pub fn is_start(skill: i32) -> bool {
    table().bosses.values().flat_map(|b| b.skills.iter().chain(&b.draw)).any(|s| s.start && s.codes.contains(&skill))
}

/// An effect a row keeps on the players (a row with `debuff`), whoever puts it.
pub fn is_debuff(skill: i32) -> bool {
    table().bosses.values().flat_map(|b| b.skills.iter().chain(&b.draw)).any(|s| s.debuff && s.codes.contains(&skill))
}

/// The Colours team a cast puts its target in: 1 red, 2 blue.
pub fn team_of(skill: i32) -> Option<u8> {
    let t = &table().teams;
    (skill == t.red).then_some(1).or((skill == t.blue).then_some(2))
}

/// A mechanic about to land: shown from `show_at` (ms), counting down to `impact`. `id` names it (i18n `mech.<id>`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MechAlert {
    pub boss: i32,
    pub id: String,
    pub lethal: bool,
    #[serde(skip)]
    pub show_at: i64,
    pub impact: i64,
}

#[derive(Debug, Clone, Copy)]
struct Cast {
    t: i64,
    caster: i32,
    skill: i32,
    cast_ms: i32,
    target: i32,
}

#[derive(Debug, Clone, Copy)]
struct Mark {
    t: i64,
    skill: i32,
    x: i32,
    y: i32,
    delay_ms: i32,
}

#[derive(Debug, Clone, Copy)]
struct Object {
    from: i64,
    to: Option<i64>,
    code: i32,
    x: i32,
    y: i32,
    heading: i32,
}

#[derive(Debug, Default)]
pub struct BossScene {
    /// Each boss's facing (ms, degrees), on each turn of at least 2 degrees.
    headings: HashMap<i32, VecDeque<(i64, i32)>>,
    casts: VecDeque<Cast>,
    marks: VecDeque<Mark>,
    /// Objects on the ground by entity, and those gone (the game hands their entity ids out again).
    objects: HashMap<i32, Object>,
    gone_objects: VecDeque<Object>,
    /// Colours team changes (ms, player, 1 red / 2 blue) and each player's team now.
    teams: VecDeque<(i64, i32, u8)>,
    team_now: HashMap<i32, u8>,
    /// Effects on players (ms, player, skill, duration ms), of the rows with `debuff`.
    debuffs: VecDeque<(i64, i32, i32, i32)>,
    /// Each boss's pull start (a player's first cast on it): the enrage clock.
    pulls: HashMap<i32, i64>,
    /// The last time each mechanic of each boss started, for one alert per cast.
    started: HashMap<(i32, &'static str), i64>,
    pending: Vec<MechAlert>,
    /// Each boss's current HP (ms, HP), on change.
    hp: HashMap<i32, VecDeque<(i64, i32)>>,
    /// Hits players took from mobs: (ms, player, damage, skill).
    taken: VecDeque<(i64, i32, i32, i32)>,
    /// Bosses gone (dead or despawned) since the last `take_gone`: the popup drops their cards already shown.
    gone: Vec<i32>,
}

impl BossScene {
    /// A boss faces `heading` degrees at `t`.
    pub fn note_heading(&mut self, boss: i32, t: i64, heading: f32) {
        if !heading.is_finite() || heading.abs() > 360.0 {
            return;
        }
        let deg = heading.round() as i32;
        let track = self.headings.entry(boss).or_default();
        if track.back().is_some_and(|&(lt, ld)| t < lt || ((deg - ld + 540).rem_euclid(360) - 180).abs() < 2) {
            return;
        }
        track.push_back((t, deg));
        while track.front().is_some_and(|&(ft, _)| t - ft > KEEP_MS) {
            track.pop_front();
        }
    }

    /// A boss's current HP read at `t`.
    pub fn note_hp(&mut self, boss: i32, t: i64, hp: i32) {
        let track = self.hp.entry(boss).or_default();
        let first = track.len() < 2;
        match track.back_mut() {
            Some(last) if t < last.0 || last.1 == hp => return,
            Some(last) if t - last.0 < HP_STEP_MS && !first => last.1 = hp,
            _ => track.push_back((t, hp)),
        }
        while track.front().is_some_and(|&(ft, _)| t - ft > KEEP_MS) {
            track.pop_front();
        }
    }

    /// A player hit by a mob at `t`.
    pub fn note_taken(&mut self, t: i64, player: i32, damage: i64, skill: i32) {
        self.taken.push_back((t, player, damage.clamp(0, i32::MAX as i64) as i32, skill));
        while self.taken.front().is_some_and(|e| t - e.0 > KEEP_MS) {
            self.taken.pop_front();
        }
    }

    /// A cast announced by a boss or one of its objects (`09 38`) aimed at `x y`; `caster_code` the caster's NPC code,
    /// for the alerts. An aimed one is also a ground marker until its hit.
    #[allow(clippy::too_many_arguments)]
    pub fn note_cast(&mut self, t: i64, caster: i32, caster_code: Option<i32>, skill: i32, cast_ms: i32, target: i32, x: f32, y: f32) {
        if is_aimed(skill) && [x, y].iter().all(|v| v.is_finite() && v.abs() < 1e6) {
            self.note_mark(t, skill, x, y, cast_ms);
        }
        self.casts.push_back(Cast { t, caster, skill, cast_ms, target });
        while self.casts.front().is_some_and(|c| t - c.t > KEEP_MS) {
            self.casts.pop_front();
        }
        let Some(def) = caster_code.and_then(boss_def) else { return };
        let Some(s) = def.skills.iter().find(|s| s.codes.contains(&skill)) else { return };
        let last = self.started.insert((caster, s.id.as_str()), t);
        if last.is_some_and(|l| t - l < SAME_CAST_MS) {
            return;
        }
        let impact = t + s.impact_ms;
        self.pending.push(MechAlert { boss: caster, id: s.id.clone(), lethal: s.lethal, show_at: (impact - s.lead * 1000).max(t), impact });
    }

    /// A cast called off (`0c 38`) while under way: dropped with its alert, its area never comes (Ludra's last casts of a
    /// pull, announced and called off in the same millisecond, were drawn as areas that never struck). Nothing when no
    /// cast of that skill by that caster is under way.
    pub fn note_cancel(&mut self, t: i64, caster: i32, caster_code: Option<i32>, skill: i32) {
        let Some(at) = self.casts.iter().rposition(|c| c.caster == caster && c.skill == skill && t <= c.t + c.cast_ms as i64) else { return };
        let cast = self.casts.remove(at).unwrap();
        if let Some(s) = caster_code.and_then(boss_def).and_then(|d| d.skills.iter().find(|s| s.codes.contains(&skill))) {
            self.pending.retain(|a| !(a.boss == caster && a.id == s.id && a.impact == cast.t + s.impact_ms));
            self.started.remove(&(caster, s.id.as_str()));
        }
    }

    /// A player cast on a boss: its first starts the pull, and the enrage clock if the boss has one.
    pub fn note_pull(&mut self, boss: i32, boss_code: Option<i32>, t: i64) {
        if self.pulls.contains_key(&boss) {
            return;
        }
        self.pulls.insert(boss, t);
        if let Some(e) = boss_code.and_then(boss_def).and_then(|d| d.enrage.as_ref()) {
            let impact = t + e.ms;
            self.pending.push(MechAlert { boss, id: "enrage".into(), lethal: true, show_at: impact - e.lead * 1000, impact });
        }
    }

    /// A ground marker.
    pub fn note_mark(&mut self, t: i64, skill: i32, x: f32, y: f32, delay_ms: i32) {
        self.marks.push_back(Mark { t, skill, x: x.round() as i32, y: y.round() as i32, delay_ms });
        while self.marks.front().is_some_and(|m| t - m.t > KEEP_MS) {
            self.marks.pop_front();
        }
    }

    /// A mechanic object spawns.
    pub fn note_object(&mut self, id: i32, t: i64, code: i32, x: f32, y: f32, heading: f32) {
        if self.objects.len() > 512 {
            self.objects.retain(|_, o| t - o.from <= KEEP_MS);
        }
        while self.gone_objects.front().is_some_and(|o| t - o.from > KEEP_MS) {
            self.gone_objects.pop_front();
        }
        let heading = if heading.is_finite() && heading.abs() <= 360.0 { heading.round() as i32 } else { 0 };
        // A respawn on an id still standing (no `42 36` seen) ends the one before.
        let new = Object { from: t, to: None, code, x: x.round() as i32, y: y.round() as i32, heading };
        if let Some(old) = self.objects.insert(id, new) {
            self.gone_objects.push_back(Object { to: Some(t), ..old });
        }
    }

    /// An entity despawns or dies: an object ends, a boss's pull ends with its pending alerts.
    pub fn note_gone(&mut self, id: i32, t: i64) {
        if let Some(o) = self.objects.remove(&id) {
            self.gone_objects.push_back(Object { to: Some(t), ..o });
        }
        // The next pull deals the Colours teams again: each player's first team in it is a change.
        if self.pulls.remove(&id).is_some() {
            self.team_now.clear();
            self.gone.push(id);
        }
        self.pending.retain(|a| a.boss != id);
    }

    /// A cast putting a player in a Colours team.
    pub fn note_team(&mut self, t: i64, player: i32, team: u8) {
        if self.team_now.insert(player, team) == Some(team) {
            return;
        }
        self.teams.push_back((t, player, team));
        while self.teams.front().is_some_and(|e| t - e.0 > KEEP_MS) {
            self.teams.pop_front();
        }
    }

    /// An effect of a `debuff` row put on a player for `ms` by `caster`: kept for the replay, and an alert at its end when
    /// the row warns.
    pub fn note_debuff(&mut self, t: i64, player: i32, skill: i32, ms: i32, caster: i32, caster_code: Option<i32>) {
        self.debuffs.push_back((t, player, skill, ms));
        while self.debuffs.front().is_some_and(|e| t - e.0 > KEEP_MS) {
            self.debuffs.pop_front();
        }
        let Some(s) = caster_code.and_then(boss_def).and_then(|d| d.skills.iter().find(|s| s.codes.contains(&skill))) else { return };
        let impact = t + ms as i64;
        self.pending.push(MechAlert { boss: caster, id: s.id.clone(), lethal: s.lethal, show_at: (impact - s.lead * 1000).max(t), impact });
    }

    /// The alerts due at `now`, nearest impact first; one long past its impact is dropped.
    pub fn take_due(&mut self, now: i64) -> Vec<MechAlert> {
        let mut due: Vec<MechAlert> = Vec::new();
        self.pending.retain(|a| {
            if a.show_at > now {
                return true;
            }
            if a.impact > now - 2_000 {
                due.push(a.clone());
            }
            false
        });
        due.sort_by_key(|a| a.impact);
        due
    }

    /// The bosses gone since the last call.
    pub fn take_gone(&mut self) -> Vec<i32> {
        std::mem::take(&mut self.gone)
    }

    /// The boss's fight from `start` to `end` (ms), times from `start`: None when nothing was seen.
    pub fn fight_scene(&self, boss: i32, start: i64, end: i64) -> Option<FightScene> {
        let rel = |t: i64| (t - start) as i32;
        let inside = |t: i64| t >= start && t <= end;
        let mut scene = FightScene {
            headings: self.headings.get(&boss).map(|h| h.iter().filter(|e| inside(e.0)).map(|&(t, d)| [rel(t), d]).collect()).unwrap_or_default(),
            casts: self.casts.iter().filter(|c| inside(c.t)).map(|c| [rel(c.t), c.caster, c.skill, c.cast_ms, c.target]).collect(),
            marks: self.marks.iter().filter(|m| inside(m.t)).map(|m| [rel(m.t), m.skill, m.x, m.y, m.delay_ms]).collect(),
            objects: self.objects.values().chain(&self.gone_objects).filter(|o| inside(o.from))
                .map(|o| [rel(o.from), o.to.map_or(-1, rel), o.code, o.x, o.y, o.heading]).collect(),
            teams: self.teams.iter().filter(|e| inside(e.0)).map(|&(t, p, team)| [rel(t), p, team as i32]).collect(),
            boss_hp: self.hp.get(&boss).map(|h| h.iter().filter(|e| inside(e.0)).map(|&(t, hp)| [rel(t), hp]).collect()).unwrap_or_default(),
            taken: self.taken.iter().filter(|e| inside(e.0)).map(|&(t, p, d, s)| [rel(t), p, d, s]).collect(),
            debuffs: self.debuffs.iter().filter(|e| inside(e.0)).map(|&(t, p, s, ms)| [rel(t), p, s, ms]).collect(),
            names: Default::default(),
        };
        scene.objects.sort_unstable();
        let empty = scene.headings.is_empty() && scene.casts.is_empty() && scene.marks.is_empty() && scene.objects.is_empty()
            && scene.boss_hp.is_empty() && scene.taken.is_empty() && scene.debuffs.is_empty();
        (!empty).then_some(scene)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LUDRA: i32 = 2301038;

    #[test]
    fn the_table_reads() {
        assert!(boss_def(LUDRA).is_some_and(|d| d.enrage.is_some() && d.skills.len() >= 14));
        assert!(is_mechanic_object(2920763));
        assert!(is_mechanic_object(2920772) && is_mechanic_object(2920367), "a drawn row's objects are recorded too");
        assert!(is_aimed(1803012) && !is_aimed(1803010));
        assert_eq!((team_of(1803401), team_of(1803402), team_of(1803400)), (Some(1), Some(2), None));
    }

    #[test]
    fn a_normal_boss_reads_the_easy_ones_rows_and_its_bomb_warns_at_its_end() {
        assert!(boss_def(2301006).is_some_and(|d| d.skills.iter().any(|s| s.id == "bomb")), "Normal Rahu");
        assert!(boss_def(2301014).is_some_and(|d| d.enrage.is_some()), "Normal Ludra");
        assert!(is_debuff(1802710) && is_debuff(1802715) && !is_debuff(1802720));
        let mut s = BossScene::default();
        s.note_debuff(1_000, 5, 1802710, 20_000, 9, Some(2301006));
        let scene = s.fight_scene(9, 0, 30_000).expect("scene");
        assert_eq!(scene.debuffs, vec![[1_000, 5, 1802710, 20_000]]);
        assert!(s.take_due(15_999).is_empty());
        let due = s.take_due(16_000);
        assert_eq!(due.iter().map(|a| (a.id.as_str(), a.impact)).collect::<Vec<_>>(), [("bomb", 21_000)]);
    }

    /// Bingo: Purple Bolt (1803010) announced at 0 lands 20.8 s later; the 10 s warning shows at 10.8 s. A second
    /// announce of the same cast rings nothing more; a cast of another boss's code is no alert.
    #[test]
    fn an_alert_shows_its_lead_before_the_hit() {
        let mut s = BossScene::default();
        s.note_cast(1_000, 7, Some(LUDRA), 1803010, 1670, 7, 0.0, 0.0);
        s.note_cast(1_200, 7, Some(LUDRA), 1803010, 1670, 7, 0.0, 0.0);
        s.note_cast(1_000, 8, Some(2301030), 1803010, 1670, 8, 0.0, 0.0);
        assert!(s.take_due(11_000).is_empty());
        let due = s.take_due(11_800);
        assert_eq!(due, vec![MechAlert { boss: 7, id: "bingo1".into(), lethal: true, show_at: 11_800, impact: 21_800 }]);
        assert!(s.take_due(30_000).is_empty());
    }

    /// A cast landing sooner than its lead shows at once; the enrage warns a minute before 10:00 from the pull, and
    /// the boss leaving drops what it still had coming.
    #[test]
    fn a_called_off_cast_drops_its_area_and_alert() {
        let mut s = BossScene::default();
        s.note_cast(1_000, 7, Some(LUDRA), 1803220, 1500, 9, 0.0, 0.0);
        s.note_cancel(1_200, 7, Some(LUDRA), 1803250);
        s.note_cancel(1_200, 8, Some(LUDRA), 1803220);
        assert_eq!(s.casts.len(), 1, "another skill or caster: nothing");
        s.note_cancel(1_200, 7, Some(LUDRA), 1803220);
        assert!(s.casts.is_empty() && s.take_due(10_000).is_empty());
    }

    #[test]
    fn short_casts_show_at_once_and_a_gone_boss_drops_its_alerts() {
        let mut s = BossScene::default();
        s.note_cast(5_000, 7, Some(LUDRA), 1803250, 1500, 9, 0.0, 0.0);
        assert_eq!(s.take_due(5_000).iter().map(|a| (a.id.as_str(), a.impact)).collect::<Vec<_>>(), [("breath", 7_540)]);
        s.note_pull(7, Some(LUDRA), 10_000);
        s.note_pull(7, Some(LUDRA), 20_000);
        assert!(s.take_due(549_999).is_empty());
        assert_eq!(s.take_due(550_000).iter().map(|a| (a.id.as_str(), a.impact)).collect::<Vec<_>>(), [("enrage", 610_000)]);
        s.note_pull(9, Some(LUDRA), 10_000);
        s.note_gone(9, 20_000);
        assert!(s.take_due(600_000).is_empty());
        assert_eq!(s.take_gone(), [9], "its cards shown go too");
        assert!(s.take_gone().is_empty());
    }

    #[test]
    fn the_scene_keeps_turns_teams_and_objects_of_the_fight() {
        let mut s = BossScene::default();
        s.note_heading(7, 1_000, 90.0);
        s.note_heading(7, 1_100, 90.6);
        s.note_heading(7, 1_200, -170.0);
        s.note_team(1_500, 3, 1);
        s.note_team(1_600, 3, 1);
        s.note_object(40, 2_000, 2920763, 100.4, -200.0, 45.0);
        s.note_gone(40, 5_000);
        // The id handed out again: both objects stay.
        s.note_object(40, 6_000, 2920772, 300.0, -900.0, 0.0);
        s.note_mark(2_500, 1803220, 1.0, 2.0, 4200);
        let scene = s.fight_scene(7, 1_000, 10_000).unwrap();
        assert_eq!(scene.headings, vec![[0, 90], [200, -170]]);
        assert_eq!(scene.teams, vec![[500, 3, 1]]);
        assert_eq!(scene.objects, vec![[1_000, 4_000, 2920763, 100, -200, 45], [5_000, -1, 2920772, 300, -900, 0]]);
        assert_eq!(scene.marks, vec![[1_500, 1803220, 1, 2, 4200]]);
        assert!(s.fight_scene(7, 20_000, 30_000).is_none());
    }

    /// The Bingo's lightning lands where it aims: kept as a marker there until its hit; another cast is no marker.
    #[test]
    fn an_aimed_cast_is_a_ground_marker() {
        let mut s = BossScene::default();
        s.note_cast(1_000, 40, Some(2920757), 1803012, 2750, 3, 394.4, -21144.0);
        s.note_cast(1_000, 41, Some(2920770), 1803011, 16000, 41, 0.0, -20450.0);
        let scene = s.fight_scene(7, 0, 10_000).unwrap();
        assert_eq!(scene.marks, vec![[1_000, 1803012, 394, -21144, 2750]]);
        assert_eq!(scene.casts.len(), 2);
    }

    /// HP: a repeat is no change, readings closer than a step keep the last; hits taken keep their time and skill.
    #[test]
    fn the_scene_keeps_the_boss_hp_and_the_hits_taken() {
        let mut s = BossScene::default();
        s.note_hp(7, 1_000, 900);
        s.note_hp(7, 1_100, 900);
        s.note_hp(7, 1_300, 800);
        s.note_hp(7, 1_400, 700);
        s.note_hp(7, 1_600, 600);
        s.note_hp(8, 1_600, 5);
        s.note_taken(2_000, 3, 1_234, 1803010);
        let scene = s.fight_scene(7, 1_000, 10_000).unwrap();
        assert_eq!(scene.boss_hp, vec![[0, 900], [300, 700], [600, 600]]);
        assert_eq!(scene.taken, vec![[1_000, 3, 1_234, 1803010]]);
    }
}
