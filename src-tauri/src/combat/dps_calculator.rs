use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use crate::combat::data_storage::{now_ms, DataStorage, HealSnapshot, TargetCombatData, RECENT_WINDOW_MS};
use crate::combat::ping_tracker::PingTracker;
use crate::entity::details_context::*;
use crate::entity::dps_data::{DpsData, HealTaken};
use crate::entity::fight_record::FightRecord;
use crate::entity::job_class::JobClass;
use crate::entity::personal_data::PersonalData;
use crate::entity::summon_resolver;
use crate::i18n::lookup::{NpcLookup, SkillLookup};

/// Training dummy NPC type codes: never a boss, whatever the NPC data says.
const TRAIN_MOB_CODES: &[i32] = &[
    2300229, 2300919, 2310229, 2310919, 2320229, 2320919,
    2400032, 2400392, 2500075, 2500076, 2701376,
];

/// A PVE session keeps accumulating across mob kills until nobody has hit a
/// normal mob for this long; the next hit then starts a fresh session.
pub const PVE_SESSION_IDLE_MS: i64 = 5 * 60_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TargetSelectionMode {
    BossTargets,
    MostDamage,
    MostRecent,
    LastHitByMe,
    AllTargets,
    PvpTargets,
    PveTargets,
    /// Training dummies only: the dashboard's Trainer mode.
    DummyTargets,
}

impl TargetSelectionMode {
    pub fn from_id(id: &str) -> Self {
        match id {
            "bossTargets" => Self::BossTargets,
            "mostDamage" => Self::MostDamage,
            "mostRecent" => Self::MostRecent,
            "lastHitByMe" => Self::LastHitByMe,
            "allTargets" => Self::AllTargets,
            // The widget's old "trainTargets" (before 0.4.4) lands in PVE, which still shows dummies.
            "trainTargets" => Self::PveTargets,
            "dummyTargets" => Self::DummyTargets,
            "pvpTargets" => Self::PvpTargets,
            "pveTargets" => Self::PveTargets,
            _ => Self::LastHitByMe,
        }
    }

    pub fn id(&self) -> &'static str {
        match self {
            Self::BossTargets => "bossTargets",
            Self::MostDamage => "mostDamage",
            Self::MostRecent => "mostRecent",
            Self::LastHitByMe => "lastHitByMe",
            Self::AllTargets => "allTargets",
            Self::PvpTargets => "pvpTargets",
            Self::PveTargets => "pveTargets",
            Self::DummyTargets => "dummyTargets",
        }
    }

    /// The target kind an exclusive mode shows (see `DpsCalculator::target_kind`);
    /// None for the legacy views (Target / All / Most damage / Most recent).
    fn kind(&self) -> Option<&'static str> {
        match self {
            Self::BossTargets => Some("boss"),
            Self::PvpTargets => Some("pvp"),
            Self::PveTargets => Some("pve"),
            Self::DummyTargets => Some("train"),
            _ => None,
        }
    }
}

pub struct DpsCalculator {
    /// The clock of the "last 5 s" DPS (None: the PC's, as the hits' times); tests set it to move time on.
    now_ms: Option<fn() -> i64>,
    /// The boss HP at the last read (target id, HP): HP going up hides the kill estimate.
    last_eta_hp: Option<(i32, i64)>,
    data_storage: Arc<DataStorage>,
    skill_lookup: Arc<SkillLookup>,
    npc_lookup: Arc<NpcLookup>,
    ping_tracker: Arc<PingTracker>,
    current_target: i32,
    last_dps_snapshot: Option<DpsData>,
    last_damage_gen: i64,
    target_selection_mode: TargetSelectionMode,
    last_known_local_id: Option<i64>,
    /// A zone change reset was consumed by `get_dps`: the tick loop tells the windows, then clears it.
    pub zone_reset: bool,
    all_targets_window_ms: i64,
    nickname_job_cache: HashMap<String, String>,
    /// Saved fights: target → its last hit when saved. A boss hit again after a pause of 10 s or more
    /// (packets_20261202_162614 16:52: Talisra, 27 s off then the kill) is saved again under the same id.
    saved_boss_targets: HashMap<i32, i64>,
    /// Targets behind the last get_dps, for the merged multi-target details.
    current_target_ids: HashSet<i32>,
}

impl DpsCalculator {
    pub fn new(
        data_storage: Arc<DataStorage>,
        skill_lookup: Arc<SkillLookup>,
        npc_lookup: Arc<NpcLookup>,
        ping_tracker: Arc<PingTracker>,
    ) -> Self {
        Self {
            now_ms: None,
            last_eta_hp: None,
            data_storage,
            skill_lookup,
            npc_lookup,
            ping_tracker,
            current_target: 0,
            last_dps_snapshot: None,
            last_damage_gen: -1,
            target_selection_mode: TargetSelectionMode::BossTargets,
            last_known_local_id: None,
            zone_reset: false,
            all_targets_window_ms: 120_000,
            nickname_job_cache: HashMap::new(),
            saved_boss_targets: HashMap::new(),
            current_target_ids: HashSet::new(),
        }
    }

    pub fn set_target_selection_mode(&mut self, id: &str) {
        self.target_selection_mode = TargetSelectionMode::from_id(id);
        // Recompute on the next tick: the cached snapshot still carries the old
        // mode and target, and would be re-emitted until new damage arrives.
        // Drop it too, or an empty mode would keep showing the previous mode's rows.
        self.last_damage_gen = -1;
        self.last_dps_snapshot = None;
    }

    pub fn set_all_targets_window_ms(&mut self, ms: i64) {
        self.all_targets_window_ms = ms.clamp(10_000, 900_000);
    }

    pub fn mark_all_targets_saved(&mut self) {
        let combat = self.data_storage.get_combat_snapshot_light();
        for (&tid, td) in &combat {
            self.saved_boss_targets.insert(tid, td.last_damage_time);
        }
    }

    pub fn restart_target_selection(&mut self, clear_damage: bool) {
        self.current_target = 0;
        self.last_dps_snapshot = None;
        self.saved_boss_targets.clear();
        self.last_damage_gen = -1;
        if clear_damage {
            self.data_storage.flush();
        }
        self.data_storage.set_current_target(0);
    }

    /// The meter's data, with each row's "last 5 s" DPS worked out against the clock on every read: the cached snapshot
    /// (no new damage) would otherwise freeze it instead of letting it fall to 0.
    pub fn get_dps(&mut self) -> DpsData {
        let mut data = self.get_dps_cached();
        let since = self.now_ms.map_or_else(now_ms, |f| f()) - RECENT_WINDOW_MS;
        for p in data.map.values_mut() {
            let dmg: i64 = p.recent.iter().filter(|&&(t, _)| t > since).map(|&(_, d)| d).sum();
            p.dps_now = dmg as f64 * 1000.0 / RECENT_WINDOW_MS as f64;
        }
        // Time to kill: the boss's HP (the live feed, else max minus what was dealt) over the group's recent DPS.
        let hp = if data.target_max_hp <= 0 {
            -1
        } else if data.target_current_hp >= 0 {
            data.target_current_hp
        } else {
            (data.target_max_hp - data.target_total_damage).max(0)
        };
        let rising = self.last_eta_hp.is_some_and(|(id, h)| id == data.target_id && hp > h);
        self.last_eta_hp = Some((data.target_id, hp));
        let group_now: f64 = data.map.values().map(|p| p.dps_now).sum();
        data.target_eta_ms = if data.target_id != 0 && hp > 0 && group_now > 0.0 && !rising {
            (hp as f64 * 1000.0 / group_now) as i64
        } else {
            -1
        };
        data
    }

    fn get_dps_cached(&mut self) -> DpsData {
        // A zone change flushed combat data; drop our cached snapshot and saved-target
        // state so the meter resets this cycle instead of returning the stale snapshot.
        if self.data_storage.take_combat_reset_requested() {
            self.zone_reset = true;
            self.last_dps_snapshot = None;
            self.saved_boss_targets.clear();
            self.last_damage_gen = -1;
            self.current_target = 0;
            self.data_storage.set_current_target(0);
        }

        let current_local_id = self.data_storage.local_player_id();
        if current_local_id != self.last_known_local_id {
            // The local player can churn entity ids several times per fight, so
            // this fires repeatedly. Only invalidate the snapshot so the "you"
            // highlight follows the new id — do NOT restart target selection,
            // which would drop the current target/segment on every change.
            self.last_known_local_id = current_local_id;
            self.last_damage_gen = -1;
        }

        // If no new damage since last cycle, return cached result. The stagger
        // gauge moves without damage (it first shows up, breaks and refills on
        // its own packets and timer), so it is read fresh even then.
        let current_gen = self.data_storage.damage_generation();
        if current_gen == self.last_damage_gen {
            if let Some(snapshot) = self.last_dps_snapshot.as_mut() {
                snapshot.target_stagger = self.data_storage.get_stagger(self.current_target);
                return snapshot.clone();
            }
        }
        self.last_damage_gen = current_gen;

        // Get pre-computed aggregates (cheap — small map, not 17K packets).
        // Light snapshot: skips per-hit timestamps (unused here, grows unbounded).
        let mut combat_data = self.data_storage.get_combat_snapshot_light();
        let pvp_ids = self.data_storage.get_pvp_target_ids();
        let mob_data = self.data_storage.get_mob_data();
        let nickname_data = self.data_storage.get_nicknames();
        let summon_data = self.data_storage.get_summon_data();

        let mut dps_data = DpsData::new();
        dps_data.local_player_id = current_local_id;

        // What the engine is recording right now: the last target anyone hit,
        // whichever mode is on screen.
        if let Some((&rid, _)) = combat_data.iter().max_by_key(|(_, td)| td.last_damage_time) {
            let kind = self.target_kind(rid, &mob_data, &pvp_ids);
            dps_data.recording_kind = kind.to_string();
            dps_data.recording_name = if kind == "pvp" {
                resolve_nickname(rid, &nickname_data, &summon_data)
            } else {
                self.resolve_target_name(rid)
            };
        }
        dps_data.heals = self.heal_rows(&nickname_data, &summon_data);

        // Each target belongs to exactly one exclusive mode. The legacy views
        // keep seeing everything but PvP, as before.
        match self.target_selection_mode.kind() {
            Some(kind) => combat_data.retain(|&id, _| {
                let k = self.target_kind(id, &mob_data, &pvp_ids);
                // Trainer: a dummy whose spawn we never saw (already in view when capture started, or a dummy code
                // not in the NPC data) has no code, so it read as "pve" and the test missed its hits.
                let unseen_dummy = kind == "train" && k == "pve" && !mob_data.contains_key(&id);
                k == kind || (kind == "pve" && k == "train") || unseen_dummy
            }),
            None => combat_data.retain(|id, _| !pvp_ids.contains(id)),
        }
        if self.target_selection_mode == TargetSelectionMode::PveTargets {
            keep_last_session(&mut combat_data);
        }

        // Decide target
        let (target_ids, target_name, tracking_id) = self.decide_target(&combat_data, &nickname_data, &summon_data);
        dps_data.target_name = target_name;
        dps_data.target_mode = self.target_selection_mode.id().to_string();
        self.current_target = tracking_id;
        self.current_target_ids = target_ids.clone();
        dps_data.target_id = self.current_target;
        self.data_storage.set_current_target(self.current_target);

        // Boss HP bar source: spawn-time max HP of the single boss target. Only
        // meaningful for a single target (multi-target HP can't be summed sanely),
        // so leave it 0 otherwise and let the frontend hide the bar.
        let target_max_hp = if self.current_target != 0 {
            self.data_storage.get_mob_hp(self.current_target).unwrap_or(0) as i64
        } else {
            0
        };
        dps_data.target_max_hp = target_max_hp;

        // Real current HP from the live feed (-1 if none seen). Preferred over the
        // derived max-minus-damage bar when available.
        let target_current_hp = if self.current_target != 0 {
            self.data_storage
                .get_mob_current_hp(self.current_target)
                .map(|h| h as i64)
                .unwrap_or(-1)
        } else {
            -1
        };
        dps_data.target_current_hp = target_current_hp;
        // No target (id 0) has no stagger entry, so this is None then.
        let target_stagger = self.data_storage.get_stagger(self.current_target);
        dps_data.target_stagger = target_stagger;

        // Collect actors from selected targets
        let mut combined_actors: HashMap<i32, i64> = HashMap::new();
        let mut combined_jobs: HashMap<i32, Option<JobClass>> = HashMap::new();
        let mut combined_recent: HashMap<i32, Vec<(i64, i64)>> = HashMap::new();
        for &tid in &target_ids {
            if let Some(target_data) = combat_data.get(&tid) {
                for (&actor_id, actor_data) in &target_data.actors {
                    *combined_actors.entry(actor_id).or_insert(0) += actor_data.total_damage;
                    combined_recent.entry(actor_id).or_default().extend(actor_data.recent.iter().copied());
                    if actor_data.job.is_some() && combined_jobs.get(&actor_id).and_then(|j| j.as_ref()).is_none() {
                        combined_jobs.insert(actor_id, actor_data.job);
                    }
                }
            }
        }

        // Calculate battle time
        let battle_time = if self.current_target != 0 {
            combat_data.get(&self.current_target)
                .map(|td| (td.last_damage_time - td.first_damage_time).max(0))
                .unwrap_or(0)
        } else if !target_ids.is_empty() {
            // Multi-target: time with any selected target under attack. (The max
            // of the per-target spans froze once a long fight ended, and the
            // overlay then treated the still-running fight as over.)
            active_time(target_ids.iter().filter_map(|tid| combat_data.get(tid)))
        } else {
            0
        };

        if (battle_time == 0 && combined_actors.is_empty()) || combined_actors.is_empty() {
            if let Some(ref mut snapshot) = self.last_dps_snapshot {
                snapshot.target_name = dps_data.target_name.clone();
                snapshot.target_mode = dps_data.target_mode.clone();
                snapshot.target_id = dps_data.target_id;
                snapshot.target_max_hp = target_max_hp;
                snapshot.target_total_damage = 0;
                snapshot.target_current_hp = target_current_hp;
                snapshot.target_stagger = target_stagger;
                snapshot.recording_kind = dps_data.recording_kind.clone();
                snapshot.recording_name = dps_data.recording_name.clone();
                snapshot.heals = dps_data.heals.clone();
                return snapshot.clone();
            }
            self.last_dps_snapshot = Some(dps_data.clone());
            return dps_data;
        }

        // Build canonical nickname map from aggregates
        let canonical = build_nickname_canonical_map_from_aggregates(&combined_actors, &summon_data, &nickname_data, current_local_id.map(|v| v as i32));

        let mut total_damage: f64 = 0.0;

        // Build PersonalData from aggregates (no packet iteration!)
        for (&actor_id, &damage) in &combined_actors {
            let raw_uid = summon_resolver::resolve(actor_id, &summon_data);
            if raw_uid <= 0 { continue; }
            let nickname = resolve_nickname(raw_uid, &nickname_data, &summon_data);
            let uid = *canonical.get(&nickname).unwrap_or(&raw_uid);

            total_damage += damage as f64;

            let entry = dps_data.map.entry(uid).or_insert_with(|| {
                let cached_job = self.cached_job(&nickname);
                if let Some(job) = cached_job {
                    PersonalData::with_job(nickname.clone(), job)
                } else {
                    PersonalData::new(nickname.clone())
                }
            });

            if entry.nickname != nickname {
                entry.nickname = nickname.clone();
            }

            entry.amount += damage as f64;
            entry.recent.extend(combined_recent.remove(&actor_id).unwrap_or_default());

            if entry.job.is_empty() {
                if let Some(job) = combined_jobs.get(&actor_id).and_then(|j| *j) {
                    entry.job = job.class_name().to_string();
                    self.cache_job(&nickname, job.class_name());
                }
            }
        }

        // Orphan summon inference: attribute an entity that is really a summon to
        // the player who owns it, for the summons the spawn packet never covered.
        //
        // Two things used to make this miss the case it exists for. It required the
        // owner to be NAMED, and it skipped anything in `known_player_ids` — but a
        // summon lands in that set automatically, because skills like Divine Aura
        // (17153450) sit in the player band and `append_damage` classifies any
        // actor using one as a player. So a Cleric's aura was filed as a player and
        // then never reconsidered, which is why it showed as its own `#id` row next
        // to an equally-unnamed Cleric.
        //
        // The discriminator is the power scalar carried in every damage record: a
        // summon inherits its owner's (see `DataStorage::actor_power_scalars`).
        // Matched against ground truth from a capture where the spawn packets DID
        // arrive — 81 known summon/owner pairs — scalar + class + "the owner has a
        // real rotation" decided 43 of them with **zero** wrong answers and never
        // merged a real player into another.
        let known_players = self.data_storage.get_known_player_ids();
        let scalars = self.data_storage.get_power_scalars();
        // Distinct skills per actor, taken from the combat aggregates — this fast
        // path builds PersonalData from totals and leaves `analyzed_data` empty,
        // so counting that instead would silently read zero for everyone.
        let mut skill_counts: HashMap<i32, HashSet<i32>> = HashMap::new();
        for &tid in &target_ids {
            if let Some(target_data) = combat_data.get(&tid) {
                for (&actor_id, actor_data) in &target_data.actors {
                    let e = skill_counts.entry(actor_id).or_default();
                    for &(code, _) in actor_data.skills.keys() {
                        e.insert(code);
                    }
                }
            }
        }
        let skill_sets = skill_counts;
        let skill_counts: HashMap<i32, usize> = skill_sets.iter().map(|(&k, v)| (k, v.len())).collect();
        let local_ids = self.resolve_local_ids(&summon_data);
        let can_own = |id: i32| nickname_data.contains_key(&id) || local_ids.as_ref().is_some_and(|l| l.contains(&id));
        let mut orphan_merges: Vec<(i32, i32)> = Vec::new();
        for (&uid, data) in &dps_data.map {
            if summon_data.contains_key(&uid) { continue; }
            if nickname_data.contains_key(&uid) { continue; }
            let job = &data.job;
            if job.is_empty() { continue; }
            let my_skills = skill_counts.get(&uid).copied().unwrap_or(0);

            // Original path, unchanged: an entity never classified as a player,
            // attributed to the one NAMED same-class player on the meter. The
            // "named" test is what makes "exactly one candidate" meaningful here —
            // without it, other unnamed orphans of the same class count as
            // candidates and the rule stops firing at all.
            if !known_players.contains(&uid) {
                let same_job: Vec<_> = dps_data.map.iter()
                    .filter(|(oid, od)| **oid != uid && od.job == *job && nickname_data.contains_key(oid))
                    .map(|(&oid, _)| oid)
                    .collect();
                if same_job.len() == 1 {
                    orphan_merges.push((uid, same_job[0]));
                    continue;
                }
            }

            let jobs = dps_data.map.iter().map(|(&id, d)| (id, d.job.as_str()));
            if let Some(owner) = placed_object_owner(uid, job, jobs, &skill_sets, &can_own) {
                orphan_merges.push((uid, owner));
                continue;
            }

            // Scalar path, for a summon that skill band alone made look like a
            // player. A summon spams one or two abilities; a real player runs a
            // rotation, so requiring the candidate to show at least three times as
            // many distinct skills keeps two genuine players apart even when their
            // scalars happen to coincide.
            let Some(my_scalars) = scalars.get(&uid) else { continue };
            if my_scalars.is_empty() || my_skills == 0 {
                continue;
            }
            let owners: Vec<i32> = dps_data.map.iter()
                .filter(|(oid, od)| {
                    **oid != uid
                        && od.job == *job
                        && skill_counts.get(*oid).copied().unwrap_or(0) >= 3 * my_skills
                        && scalars.get(*oid).is_some_and(|s| !s.is_disjoint(my_scalars))
                })
                .map(|(&oid, _)| oid)
                .collect();
            if owners.len() == 1 {
                tracing::debug!(
                    "Summon {} attributed to owner {} by power scalar {:?}",
                    uid, owners[0], my_scalars
                );
                orphan_merges.push((uid, owners[0]));
            }
        }
        for &(orphan, owner) in &orphan_merges {
            if let Some(orphan_data) = dps_data.map.remove(&orphan) {
                if let Some(owner_data) = dps_data.map.get_mut(&owner) {
                    owner_data.merge_from(&orphan_data);
                }
            }
        }

        // Healing done, on the healer's row: same summon / nickname / orphan
        // resolution as the damage above. The store holds every heal since the
        // last reset (it is not split per target). A known player who healed but
        // dealt no damage here gets a row of their own, so the widget's HEAL view
        // lists them; their job comes from the cache or their heal skills.
        let orphan_owner: HashMap<i32, i32> = orphan_merges.into_iter().collect();
        let heal_party = self.data_storage.get_party_members();
        // Your force / battlefield side, once you are on its roster: the first packets name other groups before yours
        // (20:47:10, your group at 20:50:19), and a force you left no longer names you.
        let force = self.data_storage.battle_team_names();
        let me = self.data_storage.local_character_name();
        let in_force = force.len() > 1 && me.as_deref().is_some_and(|m| force.contains(m.trim()));
        for (&actor_id, skills) in &self.data_storage.get_heal_snapshot() {
            let raw_uid = summon_resolver::resolve(actor_id, &summon_data);
            if raw_uid <= 0 { continue; }
            let nickname = resolve_nickname(raw_uid, &nickname_data, &summon_data);
            let uid = *canonical.get(&nickname).unwrap_or(&raw_uid);
            let uid = *orphan_owner.get(&uid).unwrap_or(&uid);
            let healed: i64 = skills.values().map(|h| h.total_heal).sum();
            if let Some(p) = dps_data.map.get_mut(&uid) {
                p.heal_done += healed;
                continue;
            }
            if !known_players.contains(&uid) && !nickname_data.contains_key(&uid) { continue; }
            // A heal-only row is for your party or force (and you): a stranger who healed or buffed
            // nearby was the 6th row in a 5-man instance.
            if (!heal_party.is_empty() || in_force) && !heal_party.contains_key(&nickname) && !(in_force && force.contains(&nickname)) && !local_ids.as_ref().is_some_and(|l| l.contains(&uid)) { continue; }
            let job = self.cached_job(&nickname).or_else(|| {
                skills.keys()
                    .find_map(|&(code, _)| JobClass::convert_from_skill(code))
                    .map(|j| j.class_name().to_string())
            });
            let Some(job) = job else { continue };
            let mut healer = PersonalData::with_job(nickname, job);
            healer.heal_done = healed;
            dps_data.map.insert(uid, healer);
        }

        // In a force (Abyss) or on a battlefield side the meter shows that force and you: the hundreds of strangers on
        // the same boss go (packets_20261126_204704: 1200 rows, the top ones strangers, the party nowhere). Shares are
        // of the force's damage.
        // Only once you are on that roster (`in_force`).
        let mut share_total = total_damage;
        if in_force {
            let party = self.data_storage.get_party_members();
            let keep = |uid: &i32, name: &String| {
                force.contains(name) || party.contains_key(name) || local_ids.as_ref().is_some_and(|l| l.contains(uid))
            };
            dps_data.map.retain(|uid, d| keep(uid, &d.nickname));
            dps_data.heals.retain(|h| keep(&h.id, &h.nickname));
            share_total = dps_data.map.values().map(|d| d.amount).sum::<f64>().max(1.0);
        }

        // Filter and compute DPS
        let party_members = self.data_storage.get_party_members();
        let bt = battle_time.max(1000);
        let mut to_remove = Vec::new();
        // Solo there is no roster: your own row takes your own record's figure.
        let own = crate::capture::equip_parser::snapshot();
        let own_power = own.combat_power_now.or(own.combat_power).unwrap_or(0) as i64;
        for (&uid, data) in &mut dps_data.map {
            // Combat power joins on the character name: the roster carries an
            // account-level dbid, not the session entity id keyed here.
            data.combat_power = party_members
                .get(&data.nickname)
                .map(|m| m.combat_power)
                .filter(|&cp| cp > 0)
                .unwrap_or_else(|| if local_ids.as_ref().is_some_and(|ids| ids.contains(&uid)) { own_power } else { 0 });
            if data.job.is_empty() {
                if local_ids.as_ref().is_some_and(|ids| ids.contains(&uid)) {
                    data.job = "Unknown".to_string();
                } else {
                    to_remove.push(uid);
                    continue;
                }
            }
            data.dps = data.amount / bt as f64 * 1000.0;
            data.hps = data.heal_done as f64 / bt as f64 * 1000.0;
            data.damage_contribution = data.amount / share_total * 100.0;
        }
        for uid in to_remove {
            dps_data.map.remove(&uid);
        }

        // Aggro: the hits the mobs of this view landed on each player.
        let mob_hits = self.data_storage.get_mob_hits();
        for tid in &target_ids {
            for (pid, &(dmg, hits)) in mob_hits.get(tid).into_iter().flatten() {
                if let Some(p) = dps_data.map.get_mut(pid) {
                    p.hits_taken += hits;
                    p.damage_taken += dmg;
                }
            }
        }
        // Only the deaths of the pull on screen: a boss attempted again starts its count over.
        let pull_start = target_ids.iter().filter_map(|tid| combat_data.get(tid)).map(|td| td.first_damage_time).min().unwrap_or(0);
        for d in self.data_storage.get_deaths() {
            if d.ts < pull_start {
                continue;
            }
            if let Some(p) = dps_data.map.get_mut(&d.actor_id) {
                p.deaths += 1;
            }
        }
        for h in &mut dps_data.heals {
            if let Some(p) = dps_data.map.get(&h.id) {
                h.job = p.job.clone();
            }
        }

        dps_data.battle_time = battle_time;
        // total_damage here is the cumulative damage to the selected target(s).
        // Paired with target_max_hp it yields remaining = max(0, max_hp - dealt).
        dps_data.target_total_damage = total_damage as i64;
        // If the boss is dead, force the bar to empty. The derived remaining can
        // leave a sliver because the meter never observes every last hit (there is
        // no live boss HP packet), so a kill should still read 0%.
        if target_max_hp > 0
            && self.current_target != 0
            && self.data_storage.is_entity_dead(self.current_target)
        {
            dps_data.target_total_damage = target_max_hp;
            dps_data.target_current_hp = 0;
        }
        self.last_dps_snapshot = Some(dps_data.clone());
        dps_data
    }

    fn decide_target(
        &mut self,
        combat_data: &HashMap<i32, TargetCombatData>,
        _nickname_data: &HashMap<i32, String>,
        summon_data: &HashMap<i32, i32>,
    ) -> (HashSet<i32>, String, i32) {
        let mob_data = self.data_storage.get_mob_data();

        match self.target_selection_mode {
            TargetSelectionMode::MostDamage => {
                let best = combat_data.iter()
                    .max_by_key(|(_, td)| td.total_damage);
                match best {
                    Some((&id, _)) => {
                        let name = self.resolve_target_name(id);
                        (HashSet::from([id]), name, id)
                    }
                    None => (HashSet::new(), String::new(), 0),
                }
            }
            TargetSelectionMode::MostRecent => {
                let best = combat_data.iter()
                    .max_by_key(|(_, td)| td.last_damage_time);
                match best {
                    Some((&id, _)) => {
                        let name = self.resolve_target_name(id);
                        (HashSet::from([id]), name, id)
                    }
                    None => (HashSet::new(), String::new(), 0),
                }
            }
            TargetSelectionMode::BossTargets => {
                let boss_targets: Vec<_> = combat_data.keys()
                    .filter(|&&tid| {
                        if let Some(&mob_code) = mob_data.get(&tid) {
                            self.npc_lookup.is_boss(mob_code)
                        } else {
                            false
                        }
                    })
                    .cloned()
                    .collect();

                // No fallback to other targets: a mob that isn't a boss belongs
                // to PVE. (Falling back to the most-damaged target kept showing an
                // old mob while the new one's damage never appeared.)
                match boss_targets.iter()
                    .max_by_key(|&&tid| combat_data.get(&tid).map(|td| td.last_damage_time).unwrap_or(0))
                {
                    Some(&best) => {
                        let name = self.resolve_target_name(best);
                        (HashSet::from([best]), name, best)
                    }
                    None => (HashSet::new(), String::new(), 0),
                }
            }
            TargetSelectionMode::AllTargets => {
                let all: HashSet<i32> = combat_data.keys().cloned().collect();
                (all, "All Targets".to_string(), 0)
            }
            // get_dps already narrowed combat_data to the mode's targets.
            TargetSelectionMode::PvpTargets => (combat_data.keys().cloned().collect(), "PvP".to_string(), 0),
            TargetSelectionMode::PveTargets => (combat_data.keys().cloned().collect(), "PVE".to_string(), 0),
            // Trainer: every dummy hit since the reset, named after the last one hit.
            TargetSelectionMode::DummyTargets => {
                let name = combat_data.iter().max_by_key(|(_, td)| td.last_damage_time)
                    .map(|(&id, _)| self.resolve_target_name(id)).unwrap_or_default();
                (combat_data.keys().cloned().collect(), name, 0)
            }
            TargetSelectionMode::LastHitByMe => {
                let local_ids = self.resolve_local_ids(summon_data);
                if let Some(ref ids) = local_ids {
                    // Find the target most recently damaged by the local player
                    let mut best_target: Option<(i32, i64)> = None;
                    for (&target_id, target_data) in combat_data {
                        for (&actor_id, actor_data) in &target_data.actors {
                            let resolved = summon_resolver::resolve(actor_id, summon_data);
                            if ids.contains(&resolved) {
                                let ts = actor_data.last_damage_time;
                                if best_target.is_none() || ts > best_target.unwrap().1 {
                                    best_target = Some((target_id, ts));
                                }
                            }
                        }
                    }
                    match best_target {
                        Some((id, _)) => {
                            let name = self.resolve_target_name(id);
                            (HashSet::from([id]), name, id)
                        }
                        None => (HashSet::new(), String::new(), 0),
                    }
                } else {
                    // Not identified — fall back to most recently damaged target
                    let best = combat_data.iter()
                        .max_by_key(|(_, td)| td.last_damage_time);
                    match best {
                        Some((&id, _)) => {
                            let name = self.resolve_target_name(id);
                            (HashSet::from([id]), name, id)
                        }
                        None => (HashSet::new(), String::new(), 0),
                    }
                }
            }
        }
    }

    /// The one kind a target's damage belongs to: "pvp" for a player, "train" for a training dummy,
    /// "boss" for an NPC flagged boss in the NPC data, "pve" for everything else (mobs whose spawn we
    /// never saw included). The meter's PVE mode shows "train" too; the history saves it apart.
    pub fn target_kind(&self, target_id: i32, mob_data: &HashMap<i32, i32>, pvp_ids: &HashSet<i32>) -> &'static str {
        if pvp_ids.contains(&target_id) {
            return "pvp";
        }
        match mob_data.get(&target_id) {
            Some(&code) if self.npc_lookup.is_dummy(code) || TRAIN_MOB_CODES.contains(&code) => "train",
            Some(&code) if self.npc_lookup.is_boss(code) => "boss",
            _ => "pve",
        }
    }

    /// Healing received per player since the last reset. Only players are
    /// listed (a mob healing itself is not a heal anyone cares about).
    fn heal_rows(&self, nickname_data: &HashMap<i32, String>, summon_data: &HashMap<i32, i32>) -> Vec<HealTaken> {
        let players = self.data_storage.get_known_player_ids();
        self.data_storage.get_heals_received().into_iter()
            .filter(|(id, _)| players.contains(id) || nickname_data.contains_key(id))
            .map(|(id, (from_self, from_others))| {
                let nickname = resolve_nickname(id, nickname_data, summon_data);
                let job = self.cached_job(&nickname).unwrap_or_default();
                HealTaken { id, nickname, job, from_self, from_others }
            })
            .collect()
    }

    fn resolve_target_name(&self, target_id: i32) -> String {
        let mob_data = self.data_storage.get_mob_data();
        if let Some(&code) = mob_data.get(&target_id) {
            let name = self.npc_lookup.get_npc_name(code);
            if !name.is_empty() {
                return name;
            }
        }
        String::new()
    }

    fn resolve_local_ids(&self, summon_data: &HashMap<i32, i32>) -> Option<HashSet<i32>> {
        let local_id = self.data_storage.local_player_id()? as i32;
        let mut ids = HashSet::new();
        ids.insert(local_id);
        for (&summon, &owner) in summon_data {
            if summon_resolver::resolve(owner, summon_data) == local_id {
                ids.insert(summon);
            }
        }
        Some(ids)
    }

    fn cached_job(&self, nickname: &str) -> Option<String> {
        let key = nickname.trim().to_lowercase();
        if key.is_empty() || key.chars().all(|c| c.is_ascii_digit()) { return None; }
        self.nickname_job_cache.get(&key)
            .filter(|j| !j.is_empty() && *j != "Unknown")
            .cloned()
    }

    fn cache_job(&mut self, nickname: &str, job: &str) {
        if job.is_empty() || job == "Unknown" { return; }
        let key = nickname.trim().to_lowercase();
        if key.is_empty() || key.chars().all(|c| c.is_ascii_digit()) { return; }
        self.nickname_job_cache.insert(key, job.to_string());
    }

    pub fn snapshot_boss_fights(&mut self) -> Vec<FightRecord> {
        self.snapshot_boss_fights_inner(false)
    }

    pub fn snapshot_boss_fights_force(&mut self) -> Vec<FightRecord> {
        self.snapshot_boss_fights_inner(true)
    }

    fn snapshot_boss_fights_inner(&mut self, force: bool) -> Vec<FightRecord> {
        let mob_data = self.data_storage.get_mob_data();
        let pvp_ids = self.data_storage.get_pvp_target_ids();
        // Full snapshot once: the saved records need the per-hit timestamps.
        let combat_data = self.data_storage.get_combat_snapshot();
        let now_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);

        let mut records = Vec::new();

        // A pull the boss was wiped on, whole, under the id the periodic save already used for it.
        for (td, heals) in self.data_storage.take_wiped_attempts() {
            let battle_time = (td.last_damage_time - td.first_damage_time).max(0);
            if battle_time < 5_000 || td.total_damage <= 0 {
                continue;
            }
            let tid = td.target_id;
            let one = HashMap::from([(tid, td)]);
            let td = &one[&tid];
            let details = self.details_with_heals(&one, tid, None, &heals);
            let mut record = self.build_record(
                format!("auto_{}_{}", tid, td.first_damage_time),
                self.resolve_target_name(tid),
                tid,
                mob_data.get(&tid).copied().unwrap_or(0),
                "boss",
                td.first_damage_time,
                battle_time,
                td.total_damage,
                details,
                &one,
            );
            // A wiped pull, even when the boss dies in the next one before this save.
            record.killed = Some(false);
            records.push(record);
        }

        // Boss fights: one record per target, saved 10 s after the last hit.
        let boss_target_ids: Vec<i32> = combat_data.iter()
            .filter(|&(tid, td)| {
                self.saved_boss_targets.get(tid) != Some(&td.last_damage_time) && self.target_kind(*tid, &mob_data, &pvp_ids) == "boss"
            })
            .map(|(&tid, _)| tid)
            .collect();

        for target_id in boss_target_ids {
            let target_data = &combat_data[&target_id];
            let battle_time = (target_data.last_damage_time - target_data.first_damage_time).max(0);
            if battle_time < 5_000 || target_data.total_damage <= 0 {
                continue;
            }

            let idle_time = now_ms - target_data.last_damage_time;
            let is_ended = idle_time >= 10_000;
            let is_periodic = battle_time >= 15_000;
            if !force && !is_ended && !is_periodic {
                continue;
            }

            let mob_code = mob_data.get(&target_id).copied().unwrap_or(0);
            let mode = self.target_kind(target_id, &mob_data, &pvp_ids);
            let details = self.details_of(&combat_data, target_id, None);
            records.push(self.build_record(
                format!("auto_{}_{}", target_id, target_data.first_damage_time),
                self.resolve_target_name(target_id),
                target_id,
                mob_code,
                mode,
                target_data.first_damage_time,
                battle_time,
                target_data.total_damage,
                details,
                &combat_data,
            ));
            if is_ended {
                self.saved_boss_targets.insert(target_id, target_data.last_damage_time);
            }
        }

        // Training dummies, PVE and PvP: one record per session (all targets of that kind since the
        // last long idle), rewritten under the same id while the session grows. Dummies too: in a party each
        // player hits a dummy of their own, and one record per dummy held one player, nothing to compare.
        for kind in ["train", "pve", "pvp"] {
            let mut session: HashMap<i32, TargetCombatData> = combat_data.iter()
                .filter(|(id, _)| self.target_kind(**id, &mob_data, &pvp_ids) == kind)
                .map(|(&id, td)| (id, td.clone()))
                .collect();
            keep_last_session(&mut session);
            let Some((&first_id, first)) = session.iter().min_by_key(|(_, td)| td.first_damage_time) else {
                continue;
            };
            let start = first.first_damage_time;
            if self.saved_boss_targets.contains_key(&first_id) {
                continue;
            }
            let battle_time = active_time(session.values());
            let total: i64 = session.values().map(|td| td.total_damage).sum();
            if battle_time < 5_000 || total <= 0 {
                continue;
            }
            let last = session.values().map(|td| td.last_damage_time).max().unwrap_or(start);
            let is_ended = now_ms - last >= PVE_SESSION_IDLE_MS;
            if !force && !is_ended && battle_time < 15_000 {
                continue;
            }
            let ids: Vec<i32> = session.keys().copied().collect();
            let details = self.merged_details(&combat_data, &ids, None);
            // A dummy session is named after its dummy (and its code, for the name in every language).
            let (name, code) = if kind == "train" {
                (self.resolve_target_name(first_id), mob_data.get(&first_id).copied().unwrap_or(0))
            } else {
                (kind.to_uppercase(), 0)
            };
            let record = self.build_record(
                format!("auto_{}_{}", kind, start),
                name,
                0,
                code,
                kind,
                start,
                battle_time,
                total,
                details,
                &combat_data,
            );
            // No player of a known class in it: someone else's DoT ticking in town,
            // not a session anyone wants in the history (nor opened by the report).
            if !record.jobs.is_empty() {
                records.push(record);
            }
            if is_ended {
                self.saved_boss_targets.insert(first_id, last);
            }
        }

        records
    }

    #[allow(clippy::too_many_arguments)]
    fn build_record(
        &self,
        id: String,
        boss_name: String,
        target_id: i32,
        mob_code: i32,
        mode: &str,
        start_time_ms: i64,
        duration_ms: i64,
        total_damage: i64,
        details: TargetDetailsResponse,
        combat_data: &HashMap<i32, TargetCombatData>,
    ) -> FightRecord {
        let nickname_data = self.data_storage.get_nicknames();
        let summon_data_snap = self.data_storage.get_summon_data();

        let mut record_actors: HashMap<i32, (String, String)> = HashMap::new();
        for skill in &details.skills {
            let uid = skill.actor_id;
            record_actors.entry(uid).or_insert_with(|| {
                let nick = resolve_nickname(uid, &nickname_data, &summon_data_snap);
                let job = if !skill.job.is_empty() { skill.job.clone() }
                    else { JobClass::convert_from_skill(skill.code).map(|j| j.class_name().to_string()).unwrap_or_default() };
                (nick, job)
            });
            let entry = record_actors.get_mut(&uid).unwrap();
            if entry.1.is_empty() && !skill.job.is_empty() {
                entry.1 = skill.job.clone();
            }
        }

        let scene = if mode == "boss" { self.fight_scene(&record_actors, target_id, start_time_ms, duration_ms) } else { None };
        // A boss fight's hits taken are its own scene's (its window, its players), not the whole session's targets'.
        let taken: Option<HashMap<i32, (i64, i32)>> = (mode == "boss").then(|| {
            let mut t: HashMap<i32, (i64, i32)> = HashMap::new();
            for h in scene.iter().flat_map(|s| &s.taken) {
                let e = t.entry(h[1]).or_default();
                e.0 += h[2] as i64;
                e.1 += 1;
            }
            t
        });

        // Real in-game names for everyone (rankings and class stats show them, as in-game);
        // records saved up to 0.4.3 masked all but the local player's.
        let actors: Vec<DetailsActorSummary> = record_actors.iter()
            .map(|(&id, (nick, job))| {
                let job_class = JobClass::convert_from_skill(
                    details.skills.iter()
                        .find(|s| s.actor_id == id && !s.job.is_empty())
                        .map(|s| s.code)
                        .unwrap_or(0)
                );
                // Aggregate per-actor stats across all targets
                let (mut party_heal, mut regen, mut dmg_recv, mut hits_recv) = (0i64, 0i64, 0i64, 0i32);
                for td in combat_data.values() {
                    if let Some(ad) = td.actors.get(&id) {
                        party_heal += ad.party_heal;
                        regen += ad.regen;
                        dmg_recv += ad.damage_received;
                        hits_recv += ad.hits_received;
                    }
                }
                if let Some(t) = &taken {
                    (dmg_recv, hits_recv) = t.get(&id).copied().unwrap_or_default();
                }
                DetailsActorSummary {
                    actor_id: id,
                    nickname: nick.clone(),
                    job: job.clone(),
                    job_id: job_class.map(|j| j.class_prefix()).unwrap_or(0),
                    party_heal,
                    regen,
                    damage_received: dmg_recv,
                    hits_received: hits_recv,
                    gear: crate::capture::equip_parser::player_gear(id),
                }
            })
            .collect();

        let job_ids: Vec<i32> = actors.iter()
            .filter(|a| a.job_id > 0)
            .map(|a| a.job_id)
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();
        let jobs: Vec<String> = actors.iter()
            .filter(|a| !a.job.is_empty() && a.job != "Unknown")
            .map(|a| a.job.clone())
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();

        FightRecord {
            id,
            boss_name,
            target_id,
            start_time_ms,
            duration_ms,
            total_damage: total_damage.min(i32::MAX as i64) as i32,
            jobs,
            job_ids,
            details,
            actors,
            is_train: mode == "train",
            app_version: crate::entity::fight_record::APP_VERSION.to_string(),
            mob_code,
            mode: mode.to_string(),
            killed: (mode == "boss").then(|| self.data_storage.is_entity_dead(target_id)),
            deaths: self.fight_deaths(&record_actors, start_time_ms, duration_ms),
            // Boss fights only: a trash pull's dozens of passers-by would add megabytes to every save.
            track: if mode == "boss" { self.fight_track(&record_actors, target_id, start_time_ms, duration_ms) } else { Vec::new() },
            map: self.data_storage.player_map(),
            scene,
        }
    }

    /// The boss's scene from the fight's start to a few seconds after its end, with the names of its skills; the hits
    /// taken only of the fight's players (a field boss has passers-by).
    fn fight_scene(&self, players: &HashMap<i32, (String, String)>, target_id: i32, start_ms: i64, duration_ms: i64) -> Option<crate::entity::fight_record::FightScene> {
        let mut scene = self.data_storage.fight_scene(target_id, start_ms, start_ms + duration_ms + 5_000)?;
        scene.taken.retain(|h| players.contains_key(&h[1]));
        let codes: HashSet<i32> = scene.casts.iter().map(|c| c[2]).chain(scene.taken.iter().map(|h| h[3])).collect();
        scene.names = codes
            .into_iter()
            .filter_map(|code| Some((code, self.skill_lookup.get_skill_name(code))).filter(|(_, n)| !n.is_empty()))
            .collect();
        Some(scene)
    }

    /// Where the fight's players (you included) and its target moved from its start to a few seconds after its end.
    fn fight_track(&self, players: &HashMap<i32, (String, String)>, target_id: i32, start_ms: i64, duration_ms: i64) -> Vec<crate::entity::fight_record::FightTrack> {
        const TRAIL_MS: i64 = 5_000;
        let mut ids: HashSet<i32> = players.keys().copied().collect();
        ids.insert(target_id);
        ids.extend(self.data_storage.local_player_id().map(|l| l as i32));
        self.data_storage
            .tracks_between(&ids, start_ms, start_ms + duration_ms + TRAIL_MS)
            .into_iter()
            .map(|(actor_id, pts)| crate::entity::fight_record::FightTrack {
                actor_id,
                jumps: pts.iter().enumerate().filter(|(_, p)| p.jump).map(|(i, _)| i as u32).collect(),
                points: pts.iter().map(|p| [(p.t - start_ms) as i32, p.x, p.y]).collect(),
            })
            .collect()
    }

    /// The deaths of the fight's players between its start and a few seconds after its end (the death record can
    /// trail the last hit).
    fn fight_deaths(&self, players: &HashMap<i32, (String, String)>, start_ms: i64, duration_ms: i64) -> Vec<crate::entity::fight_record::FightDeath> {
        const TRAIL_MS: i64 = 5_000;
        self.data_storage
            .get_deaths()
            .into_iter()
            .filter(|d| players.contains_key(&d.actor_id) && d.ts >= start_ms && d.ts <= start_ms + duration_ms + TRAIL_MS)
            .map(|d| crate::entity::fight_record::FightDeath {
                actor_id: d.actor_id,
                at_ms: d.ts - start_ms,
                killer: if d.killer_id != 0 { self.resolve_target_name(d.killer_id) } else { String::new() },
                skill_code: d.skill_code,
                skill: self.skill_lookup.get_skill_name(d.skill_code),
                damage: d.damage,
            })
            .collect()
    }

    pub fn get_details_context(&self) -> DetailsContext {
        // Light snapshot: this builds per-target/per-actor summaries only — the
        // per-hit timeline is fetched separately via get_target_details.
        let combat_data = self.data_storage.get_combat_snapshot_light();
        let nickname_data = self.data_storage.get_nicknames();
        let summon_data = self.data_storage.get_summon_data();
        let mob_hp_data = self.data_storage.get_mob_hp_data();
        let mob_data = self.data_storage.get_mob_data();
        let local_ids = self.resolve_local_ids(&summon_data);
        let can_own = |id: i32| nickname_data.contains_key(&id) || local_ids.as_ref().is_some_and(|l| l.contains(&id));

        let mut actor_meta: HashMap<i32, (String, String)> = HashMap::new();
        let mut targets = Vec::new();

        for (&target_id, target_data) in &combat_data {
            let mut actor_damage: HashMap<i32, i64> = HashMap::new();
            let canonical = build_nickname_canonical_map_from_aggregates(
                &target_data.actors.iter().map(|(&id, ad)| (id, ad.total_damage)).collect(),
                &summon_data,
                &nickname_data,
                self.data_storage.local_player_id().map(|v| v as i32),
            );

            for (&actor_id, actor_data) in &target_data.actors {
                let raw_uid = summon_resolver::resolve(actor_id, &summon_data);
                if raw_uid <= 0 { continue; }
                let nickname = resolve_nickname(raw_uid, &nickname_data, &summon_data);
                let uid = *canonical.get(&nickname).unwrap_or(&raw_uid);
                *actor_damage.entry(uid).or_insert(0) += actor_data.total_damage;

                actor_meta.entry(uid).or_insert_with(|| {
                    (resolve_nickname(uid, &nickname_data, &summon_data), String::new())
                });

                if actor_meta.get(&uid).unwrap().1.is_empty() {
                    if let Some(job) = actor_data.job {
                        actor_meta.get_mut(&uid).unwrap().1 = job.class_name().to_string();
                    }
                }
            }

            // Orphan summon inference: merge true orphans (not known players) into
            // the same-class player when there is exactly one — an unambiguous
            // owner even if several such orphans share the class.
            let target_actor_ids: HashSet<i32> = actor_damage.keys().copied().collect();
            let known_players = self.data_storage.get_known_player_ids();
            let skill_sets: HashMap<i32, HashSet<i32>> = target_data.actors.iter()
                .map(|(&id, ad)| (id, ad.skills.keys().map(|&(code, _)| code).collect()))
                .collect();
            let mut orphan_merges: Vec<(i32, i32)> = Vec::new();
            for (&uid, (_, job)) in &actor_meta {
                if !target_actor_ids.contains(&uid) { continue; }
                if summon_data.contains_key(&uid) { continue; }
                if nickname_data.contains_key(&uid) { continue; }
                if job.is_empty() { continue; }
                let jobs = actor_meta.iter()
                    .filter(|(id, _)| target_actor_ids.contains(id))
                    .map(|(&id, (_, j))| (id, j.as_str()));
                if let Some(owner) = placed_object_owner(uid, job, jobs, &skill_sets, &can_own) {
                    orphan_merges.push((uid, owner));
                    continue;
                }
                if known_players.contains(&uid) { continue; }
                let same_job: Vec<i32> = actor_meta.iter()
                    .filter(|(oid, (_, oj))| **oid != uid && *oj == *job
                        && nickname_data.contains_key(oid)
                        && target_actor_ids.contains(oid))
                    .map(|(oid, _)| *oid)
                    .collect();
                if same_job.len() == 1 {
                    orphan_merges.push((uid, same_job[0]));
                }
            }
            for (orphan, owner) in &orphan_merges {
                if let Some(dmg) = actor_damage.remove(orphan) {
                    *actor_damage.entry(*owner).or_insert(0) += dmg;
                }
                actor_meta.remove(orphan);
            }
            // Remove actors with no job and no nickname
            let remove_ids: Vec<i32> = actor_damage.keys()
                .filter(|id| {
                    actor_meta.get(id).is_some_and(|(_, job)| job.is_empty() && !nickname_data.contains_key(id))
                })
                .copied().collect();
            for id in remove_ids {
                actor_damage.remove(&id);
                actor_meta.remove(&id);
            }

            let target_name = if let Some(&code) = mob_data.get(&target_id) {
                self.npc_lookup.get_npc_name(code)
            } else {
                String::new()
            };

            targets.push(DetailsTargetSummary {
                target_id,
                target_name,
                max_hp: mob_hp_data.get(&target_id).copied().unwrap_or(0),
                battle_time: (target_data.last_damage_time - target_data.first_damage_time).max(0),
                last_damage_time: target_data.last_damage_time,
                total_damage: target_data.total_damage,
                actor_damage,
            });
        }

        let actors: Vec<DetailsActorSummary> = actor_meta.iter()
            .map(|(&id, (nick, job))| {
                let job_id = if let Some(jc) = JobClass::convert_from_skill(
                    // Find a skill code from this actor's aggregate data
                    combat_data.values()
                        .flat_map(|td| td.actors.get(&id))
                        .flat_map(|ad| ad.skills.keys())
                        .find(|&&(sc, _)| JobClass::convert_from_skill(sc).is_some())
                        .map(|&(sc, _)| sc)
                        .unwrap_or(0)
                ) { jc.class_prefix() } else { 0 };
                // Aggregate per-actor stats
                let (mut party_heal, mut regen, mut dmg_recv, mut hits_recv) = (0i64, 0i64, 0i64, 0i32);
                for td in combat_data.values() {
                    if let Some(ad) = td.actors.get(&id) {
                        party_heal += ad.party_heal;
                        regen += ad.regen;
                        dmg_recv += ad.damage_received;
                        hits_recv += ad.hits_received;
                    }
                }
                DetailsActorSummary {
                    actor_id: id,
                    nickname: nick.clone(),
                    job: job.clone(),
                    job_id,
                    party_heal,
                    regen,
                    damage_received: dmg_recv,
                    hits_received: hits_recv,
                    gear: crate::capture::equip_parser::player_gear(id),
                }
            })
            .collect();

        DetailsContext {
            current_target_id: self.current_target,
            targets,
            actors,
        }
    }

    /// Skill details of one target, or — with `target_id` 0 — of every target
    /// the current multi-target mode (Train / PVE / PvP) is showing, merged.
    pub fn get_target_details(&self, target_id: i32, actor_ids: Option<&[i32]>) -> TargetDetailsResponse {
        let combat_data = self.data_storage.get_combat_snapshot();
        if target_id == 0 {
            let ids: Vec<i32> = self.current_target_ids.iter().copied().collect();
            return self.merged_details(&combat_data, &ids, actor_ids);
        }
        self.details_of(&combat_data, target_id, actor_ids)
    }

    /// Details of several targets summed per (player, skill, dot); hit times are
    /// relative to the earliest target's first hit.
    fn merged_details(
        &self,
        combat_data: &HashMap<i32, TargetCombatData>,
        ids: &[i32],
        actor_ids: Option<&[i32]>,
    ) -> TargetDetailsResponse {
        let targets: Vec<&TargetCombatData> = ids.iter().filter_map(|id| combat_data.get(id)).collect();
        let start = targets.iter().map(|td| td.first_damage_time).min().unwrap_or(0);
        let end = targets.iter().map(|td| td.last_damage_time).max().unwrap_or(0);
        let mut total: i32 = 0;
        let mut heal_skills = Vec::new();
        let mut merged: HashMap<(i32, i32, bool), DetailSkillEntry> = HashMap::new();
        for &id in ids {
            let d = self.details_of(combat_data, id, actor_ids);
            total = total.saturating_add(d.total_target_damage);
            // Healing is not per target: every call returns the same list.
            heal_skills = d.heal_skills;
            let shift = d.start_time - start;
            for mut s in d.skills {
                for ts in &mut s.hit_timestamps {
                    *ts += shift;
                }
                match merged.entry((s.actor_id, s.code, s.is_dot)) {
                    std::collections::hash_map::Entry::Vacant(v) => {
                        v.insert(s);
                    }
                    std::collections::hash_map::Entry::Occupied(mut o) => absorb(o.get_mut(), s),
                }
            }
        }
        TargetDetailsResponse {
            target_id: 0,
            max_hp: 0,
            total_target_damage: total,
            battle_time: active_time(targets.iter().copied()),
            start_time: start,
            skills: merged.into_values().collect(),
            ping_history: self.ping_tracker.get_ping_history(start, end).into_iter()
                .map(|(ts, ping)| PingPoint { ts_ms: ts - start, ping_ms: ping })
                .collect(),
            heal_skills,
        }
    }

    fn details_of(
        &self,
        combat_data: &HashMap<i32, TargetCombatData>,
        target_id: i32,
        actor_ids: Option<&[i32]>,
    ) -> TargetDetailsResponse {
        self.details_with_heals(combat_data, target_id, actor_ids, &self.data_storage.get_heal_snapshot())
    }

    /// `details_of` with the heals given: a wiped pull keeps its own, the storage already holds the next pull's.
    fn details_with_heals(
        &self,
        combat_data: &HashMap<i32, TargetCombatData>,
        target_id: i32,
        actor_ids: Option<&[i32]>,
        heals: &HealSnapshot,
    ) -> TargetDetailsResponse {
        let target_data = match combat_data.get(&target_id) {
            Some(td) => td,
            None => return TargetDetailsResponse {
                target_id,
                max_hp: 0,
                total_target_damage: 0,
                battle_time: 0,
                start_time: 0,
                skills: Vec::new(),
                ping_history: Vec::new(),
                heal_skills: Vec::new(),
            },
        };

        let summon_data = self.data_storage.get_summon_data();
        let nickname_data = self.data_storage.get_nicknames();
        let mob_hp_data = self.data_storage.get_mob_hp_data();

        let actor_damage_map: HashMap<i32, i64> = target_data.actors.iter()
            .map(|(&id, ad)| (id, ad.total_damage))
            .collect();
        let canonical = build_nickname_canonical_map_from_aggregates(&actor_damage_map, &summon_data, &nickname_data, self.data_storage.local_player_id().map(|v| v as i32));

        // Build orphan summon map
        let mut orphan_to_owner: HashMap<i32, i32> = HashMap::new();
        {
            let known_players = self.data_storage.get_known_player_ids();
            let local_ids = self.resolve_local_ids(&summon_data);
            let can_own = |id: i32| nickname_data.contains_key(&id) || local_ids.as_ref().is_some_and(|l| l.contains(&id));
            let skill_sets: HashMap<i32, HashSet<i32>> = target_data.actors.iter()
                .map(|(&id, ad)| (id, ad.skills.keys().map(|&(code, _)| code).collect()))
                .collect();
            let mut actor_jobs: HashMap<i32, String> = HashMap::new();
            for (&actor_id, actor_data) in &target_data.actors {
                let raw_uid = summon_resolver::resolve(actor_id, &summon_data);
                if raw_uid <= 0 { continue; }
                let uid = *canonical.get(&resolve_nickname(raw_uid, &nickname_data, &summon_data)).unwrap_or(&raw_uid);
                if actor_jobs.contains_key(&uid) { continue; }
                if let Some(job) = actor_data.job {
                    actor_jobs.insert(uid, job.class_name().to_string());
                }
            }
            let mut seen = HashSet::new();
            for (&actor_id, actor_data) in &target_data.actors {
                let raw_uid = summon_resolver::resolve(actor_id, &summon_data);
                if raw_uid <= 0 { continue; }
                if summon_data.contains_key(&raw_uid) || nickname_data.contains_key(&raw_uid) { continue; }
                if let Some(job) = actor_jobs.get(&raw_uid) {
                    let jobs = actor_jobs.iter().map(|(&id, j)| (id, j.as_str()));
                    if let Some(owner) = placed_object_owner(raw_uid, job, jobs, &skill_sets, &can_own) {
                        orphan_to_owner.insert(raw_uid, owner);
                        continue;
                    }
                }
                // Never merge known players — they have their own identity
                if known_players.contains(&raw_uid) { continue; }
                if !seen.insert(raw_uid) { continue; }
                // Use loose detection from any skill this actor used
                let job = actor_data.skills.keys()
                    .find_map(|&(sc, _)| JobClass::convert_from_skill_loose(sc))
                    .map(|j| j.class_name().to_string());
                let job = match job {
                    Some(j) => j,
                    None => continue,
                };
                let matching: Vec<i32> = actor_jobs.iter()
                    .filter(|(id, j)| **id != raw_uid && **j == job && nickname_data.contains_key(id))
                    .map(|(id, _)| *id)
                    .collect();
                if matching.len() == 1 {
                    orphan_to_owner.insert(raw_uid, matching[0]);
                }
            }
        }

        // Build expanded actor ID set for filtering
        let filter_uids: Option<HashSet<i32>> = actor_ids.map(|ids| {
            let canonical_ids: HashSet<i32> = ids.iter()
                .map(|&id| {
                    let nick = resolve_nickname(id, &nickname_data, &summon_data);
                    *canonical.get(&nick).unwrap_or(&id)
                })
                .collect();
            let mut expanded = HashSet::from_iter(ids.iter().copied());
            for (&actor_id, _) in &target_data.actors {
                let raw_uid = summon_resolver::resolve(actor_id, &summon_data);
                if raw_uid <= 0 { continue; }
                let remapped = *orphan_to_owner.get(&raw_uid).unwrap_or(&raw_uid);
                let nick = resolve_nickname(remapped, &nickname_data, &summon_data);
                let uid = *canonical.get(&nick).unwrap_or(&remapped);
                if canonical_ids.contains(&uid) {
                    expanded.insert(raw_uid);
                }
            }
            for (&orphan, &owner) in &orphan_to_owner {
                let nick = resolve_nickname(owner, &nickname_data, &summon_data);
                let uid = *canonical.get(&nick).unwrap_or(&owner);
                if canonical_ids.contains(&uid) {
                    expanded.insert(orphan);
                }
            }
            expanded
        });

        // Build skill entries from aggregates (no packet iteration!)
        let mut skill_map: HashMap<(i32, i32), DetailSkillEntry> = HashMap::new();
        let fight_start = target_data.first_damage_time;

        for (&actor_id, actor_data) in &target_data.actors {
            let raw_uid = summon_resolver::resolve(actor_id, &summon_data);
            if raw_uid <= 0 { continue; }

            if let Some(ref filter) = filter_uids {
                if !filter.contains(&raw_uid) { continue; }
            }

            let remapped = *orphan_to_owner.get(&raw_uid).unwrap_or(&raw_uid);
            let nickname = resolve_nickname(remapped, &nickname_data, &summon_data);
            let uid = *canonical.get(&nickname).unwrap_or(&remapped);

            for (&(raw_skill, is_dot), skill_data) in &actor_data.skills {
                // Normalize skill code
                let skill_code = {
                    let base = raw_skill - (raw_skill % 10000);
                    let base_name = self.skill_lookup.get_skill_name(base);
                    if !base_name.is_empty() {
                        let raw_name = self.skill_lookup.get_skill_name(raw_skill);
                        if raw_name.is_empty() || raw_name == base_name { base } else { raw_skill }
                    } else { raw_skill }
                };

                let dot_offset = if is_dot { 1_000_000_000 } else { 0 };
                let key = (uid, skill_code + dot_offset);
                let mut skill_name = self.skill_lookup.lookup_skill_name(skill_code);
                if is_dot && !skill_name.is_empty() {
                    skill_name = format!("{} - DOT", skill_name);
                }
                let job = JobClass::convert_from_skill(skill_code)
                    .map(|j| j.class_name().to_string())
                    .unwrap_or_default();

                let entry = skill_map.entry(key).or_insert_with(|| DetailSkillEntry {
                    actor_id: uid,
                    code: skill_code,
                    name: skill_name,
                    time: 0,
                    dmg: 0,
                    multi_hit_count: 0,
                    multi_hit_damage: 0,
                    multi_hit_hits: 0,
                    min_dmg: i32::MAX,
                    max_dmg: 0,
                    crit: 0,
                    parry: 0,
                    back: 0,
                    frontal: 0,
                    perfect: 0,
                    double: 0,
                    smite: 0,
                    powershard: 0,
                    regen: 0,
                    job,
                    is_dot,
                    hit_timestamps: Vec::new(),
                    hit_damages: Vec::new(),
                    specs: skill_data.spec_flags.to_vec(),
                });

                entry.time += skill_data.hit_count;
                // saturating: damage sums are i32 and can exceed i32::MAX across
                // a long fight / many actors — avoid overflow panic (debug) and
                // wrap-to-negative (release).
                entry.dmg = entry.dmg.saturating_add(skill_data.total_damage);
                entry.multi_hit_count += skill_data.multi_hit_count;
                entry.multi_hit_damage = entry.multi_hit_damage.saturating_add(skill_data.multi_hit_damage);
                entry.multi_hit_hits += skill_data.multi_hit_hits;
                if skill_data.min_damage < entry.min_dmg { entry.min_dmg = skill_data.min_damage; }
                if skill_data.max_damage > entry.max_dmg { entry.max_dmg = skill_data.max_damage; }
                entry.crit += skill_data.crit_count;
                entry.back += skill_data.back_count;
                entry.frontal += skill_data.frontal_count;
                entry.parry += skill_data.parry_count;
                entry.perfect += skill_data.perfect_count;
                entry.double += skill_data.double_count;
                entry.smite += skill_data.smite_count;
                entry.powershard += skill_data.powershard_count;
                entry.regen = entry.regen.saturating_add(skill_data.heal_amount);
                // Add timestamps relative to fight start
                for &ts in &skill_data.hit_timestamps {
                    entry.hit_timestamps.push(ts - fight_start);
                }
                entry.hit_damages.extend_from_slice(&skill_data.hit_damages);
                // Merge spec flags
                for (i, &flag) in skill_data.spec_flags.iter().enumerate() {
                    if flag && i < entry.specs.len() { entry.specs[i] = true; }
                }
            }
        }

        // Fix min_dmg sentinel
        for entry in skill_map.values_mut() {
            if entry.min_dmg == i32::MAX { entry.min_dmg = 0; }
        }

        // Healing done this segment, per healer/skill. Keyed by the canonical actor
        // (same nickname/orphan resolution as damage). Reuses DetailSkillEntry:
        // dmg = heal amount, time = tick count, is_dot = HoT.
        let mut heal_map: HashMap<(i32, i32), DetailSkillEntry> = HashMap::new();
        for (&actor_id, skills) in heals {
            let raw_uid = summon_resolver::resolve(actor_id, &summon_data);
            if raw_uid <= 0 { continue; }
            let remapped = *orphan_to_owner.get(&raw_uid).unwrap_or(&raw_uid);
            let nickname = resolve_nickname(remapped, &nickname_data, &summon_data);
            let uid = *canonical.get(&nickname).unwrap_or(&remapped);
            if let Some(ref filter) = filter_uids {
                if !filter.contains(&uid) { continue; }
            }
            for (&(skill_code, is_hot), hd) in skills {
                let mut skill_name = self.skill_lookup.lookup_skill_name(skill_code);
                if is_hot && !skill_name.is_empty() {
                    skill_name = format!("{} - HoT", skill_name);
                }
                let job = JobClass::convert_from_skill(skill_code)
                    .map(|j| j.class_name().to_string())
                    .unwrap_or_default();
                let key = (uid, skill_code + if is_hot { 1_000_000_000 } else { 0 });
                let entry = heal_map.entry(key).or_insert_with(|| DetailSkillEntry {
                    actor_id: uid,
                    code: skill_code,
                    name: skill_name,
                    time: 0,
                    dmg: 0,
                    multi_hit_count: 0,
                    multi_hit_damage: 0,
                    multi_hit_hits: 0,
                    min_dmg: 0,
                    max_dmg: 0,
                    crit: 0,
                    parry: 0,
                    back: 0,
                    frontal: 0,
                    perfect: 0,
                    double: 0,
                    smite: 0,
                    powershard: 0,
                    regen: 0,
                    job,
                    is_dot: is_hot,
                    hit_timestamps: Vec::new(),
                    hit_damages: Vec::new(),
                    specs: Vec::new(),
                });
                entry.dmg = entry.dmg.saturating_add(hd.total_heal.min(i32::MAX as i64) as i32);
                entry.time += hd.tick_count;
            }
        }

        let battle_time = (target_data.last_damage_time - target_data.first_damage_time).max(0);

        let ping_history = self.ping_tracker.get_ping_history(
            target_data.first_damage_time, target_data.last_damage_time
        ).into_iter()
            .map(|(ts, ping)| PingPoint { ts_ms: ts - fight_start, ping_ms: ping })
            .collect();

        TargetDetailsResponse {
            target_id,
            max_hp: mob_hp_data.get(&target_id).copied().unwrap_or(0),
            total_target_damage: target_data.total_damage as i32,
            battle_time,
            start_time: target_data.first_damage_time,
            skills: skill_map.into_values().collect(),
            ping_history,
            heal_skills: heal_map.into_values().collect(),
        }
    }
}

/// Drop every target before the last gap of PVE_SESSION_IDLE_MS without any hit,
/// leaving the current session (farming across many mobs counts as one).
fn keep_last_session(combat: &mut HashMap<i32, TargetCombatData>) {
    let mut spans: Vec<(i64, i64, i32)> = combat.iter()
        .map(|(&id, td)| (td.first_damage_time, td.last_damage_time, id))
        .collect();
    spans.sort();
    let mut from = 0;
    let mut end = i64::MIN;
    for (k, &(first, last, _)) in spans.iter().enumerate() {
        if k > 0 && first - end > PVE_SESSION_IDLE_MS {
            from = k;
        }
        end = end.max(last);
    }
    let keep: HashSet<i32> = spans[from..].iter().map(|s| s.2).collect();
    combat.retain(|id, _| keep.contains(id));
}

/// Time with at least one target under attack: the union of the targets'
/// first-to-last-hit spans, so walking between mobs doesn't dilute DPS.
fn active_time<'a>(targets: impl Iterator<Item = &'a TargetCombatData>) -> i64 {
    let mut spans: Vec<(i64, i64)> = targets.map(|td| (td.first_damage_time, td.last_damage_time)).collect();
    spans.sort();
    let mut total = 0;
    let mut cur: Option<(i64, i64)> = None;
    for (first, last) in spans {
        cur = match cur {
            Some((cf, cl)) if first <= cl => Some((cf, cl.max(last))),
            Some((cf, cl)) => {
                total += cl - cf;
                Some((first, last))
            }
            None => Some((first, last)),
        };
    }
    total + cur.map_or(0, |(cf, cl)| cl - cf)
}

fn resolve_nickname(uid: i32, nicknames: &HashMap<i32, String>, summon_data: &HashMap<i32, i32>) -> String {
    if let Some(name) = nicknames.get(&uid) {
        return name.clone();
    }
    let resolved = summon_resolver::resolve(uid, summon_data);
    if let Some(name) = nicknames.get(&resolved) {
        return name.clone();
    }
    uid.to_string()
}

/// Adds `s` into `e`, the entry of the same player, skill and dot.
fn absorb(e: &mut DetailSkillEntry, s: DetailSkillEntry) {
    e.time += s.time;
    e.dmg = e.dmg.saturating_add(s.dmg);
    e.multi_hit_count += s.multi_hit_count;
    e.multi_hit_damage = e.multi_hit_damage.saturating_add(s.multi_hit_damage);
    e.multi_hit_hits += s.multi_hit_hits;
    e.min_dmg = e.min_dmg.min(s.min_dmg);
    e.max_dmg = e.max_dmg.max(s.max_dmg);
    e.crit += s.crit;
    e.parry += s.parry;
    e.back += s.back;
    e.frontal += s.frontal;
    e.perfect += s.perfect;
    e.double += s.double;
    e.smite += s.smite;
    e.powershard += s.powershard;
    e.regen = e.regen.saturating_add(s.regen);
    e.hit_timestamps.extend(s.hit_timestamps);
    e.hit_damages.extend(s.hit_damages);
    for (k, f) in s.specs.iter().enumerate() {
        if *f && k < e.specs.len() {
            e.specs[k] = true;
        }
    }
}

/// Skill path, for a placed object: a Sorcerer's Fire Wall ticks from an id of its own, and with its spawn missed it
/// looked like a sixth party member (#31315, Judge Urahum 10/19, history auto_59360). Its one or two skills all belong
/// to the rotation of exactly one same-class player showing three times as many: that player's, its owner. Only a
/// player that `can_own` (named, or you) owns one, and is never one: your own row is unnamed at the start of a fight.
/// `jobs` lists the players of the view with their class.
fn placed_object_owner<'a>(
    uid: i32,
    job: &str,
    jobs: impl Iterator<Item = (i32, &'a str)>,
    skill_sets: &HashMap<i32, HashSet<i32>>,
    can_own: &impl Fn(i32) -> bool,
) -> Option<i32> {
    let mine = skill_sets.get(&uid).filter(|m| m.len() <= 2 && !can_own(uid))?;
    let mut owners = jobs
        .filter(|&(oid, oj)| {
            oid != uid
                && oj == job
                && can_own(oid)
                && skill_sets.get(&oid).is_some_and(|s| s.len() >= 3 * mine.len() && mine.is_subset(s))
        })
        .map(|(oid, _)| oid);
    let owner = owners.next()?;
    owners.next().is_none().then_some(owner)
}

/// The skill path on a saved fight: records written before the details knew it list a Sorcerer's Fire Wall as a
/// player of its own (the history and its details read them as they are). A record does not say which row was
/// yours, so only a named row owns one.
pub fn merge_placed_objects(record: &mut FightRecord) {
    let mut skill_sets: HashMap<i32, HashSet<i32>> = HashMap::new();
    for s in &record.details.skills {
        skill_sets.entry(s.actor_id).or_default().insert(s.code);
    }
    let named = |id: i32| record.actors.iter().any(|a| a.actor_id == id && a.nickname != id.to_string());
    let owner_of: HashMap<i32, i32> = record.actors.iter()
        .filter(|a| !a.job.is_empty())
        .filter_map(|a| {
            let jobs = record.actors.iter().map(|o| (o.actor_id, o.job.as_str()));
            Some((a.actor_id, placed_object_owner(a.actor_id, &a.job, jobs, &skill_sets, &named)?))
        })
        .collect();
    if owner_of.is_empty() {
        return;
    }
    record.actors.retain(|a| !owner_of.contains_key(&a.actor_id));
    let mut skills: HashMap<(i32, i32, bool), DetailSkillEntry> = HashMap::new();
    for mut s in std::mem::take(&mut record.details.skills) {
        s.actor_id = *owner_of.get(&s.actor_id).unwrap_or(&s.actor_id);
        match skills.entry((s.actor_id, s.code, s.is_dot)) {
            std::collections::hash_map::Entry::Vacant(v) => {
                v.insert(s);
            }
            std::collections::hash_map::Entry::Occupied(mut o) => absorb(o.get_mut(), s),
        }
    }
    record.details.skills = skills.into_values().collect();
}

fn build_nickname_canonical_map_from_aggregates(
    actor_damage: &HashMap<i32, i64>,
    summon_data: &HashMap<i32, i32>,
    nickname_data: &HashMap<i32, String>,
    local_player_id: Option<i32>,
) -> HashMap<String, i32> {
    let mut nickname_damage: HashMap<String, HashMap<i32, i64>> = HashMap::new();

    for (&actor_id, &damage) in actor_damage {
        let uid = summon_resolver::resolve(actor_id, summon_data);
        if uid <= 0 { continue; }
        let nickname = resolve_nickname(uid, nickname_data, summon_data);
        *nickname_damage.entry(nickname).or_default().entry(uid).or_insert(0) += damage;
    }

    let mut result = HashMap::new();
    for (nickname, id_damage) in &nickname_damage {
        // Pin the local player's row to their bound id so it doesn't oscillate
        // between co-existing self-ids as damage accumulates (which made the
        // frontend re-bind and thrash the meter).
        if let Some(lid) = local_player_id {
            if id_damage.contains_key(&lid) {
                result.insert(nickname.clone(), lid);
                continue;
            }
        }
        let direct_owner = id_damage.keys().find(|&&id| nickname_data.get(&id).is_some_and(|n| n == nickname));
        let canonical = direct_owner.copied()
            .or_else(|| id_damage.iter().max_by_key(|(_, d)| *d).map(|(id, _)| *id));
        if let Some(id) = canonical {
            result.insert(nickname.clone(), id);
        }
    }
    result
}

#[cfg(test)]
mod mode_tests {
    use super::*;
    use crate::entity::damage_packet::ParsedDamagePacket;

    const ME: i32 = 1000;
    const MATE: i32 = 1001;
    const WOLF_A: i32 = 5001;
    const WOLF_B: i32 = 5002;
    const BOSS: i32 = 6001;
    const DUMMY: i32 = 7001;
    const FOE: i32 = 8001;
    const SKILL: i32 = 11_020_000; // player class band -> a job
    const MOB_SKILL: i32 = 1_234_567; // 7-digit NPC skill

    fn now() -> i64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis() as i64
    }

    fn setup() -> (Arc<DataStorage>, DpsCalculator) {
        let storage = Arc::new(DataStorage::new());
        let npc = Arc::new(NpcLookup::new());
        npc.load_from_json(
            r#"{"2000002":{"name":"Wolf","isBoss":false},
                "2100001":{"name":"Big Boss","isBoss":true},
                "2920973":{"name":"Klaw","isBoss":true},
                "2300229":{"name":"Training Scarecrow","isBoss":true,"isDummy":true}}"#,
        );
        storage.set_local_player_id(Some(ME as i64));
        for (id, code) in [(WOLF_A, 2000002), (WOLF_B, 2000002), (BOSS, 2100001), (DUMMY, 2300229)] {
            storage.append_mob(id, code);
            if npc.is_boss(code) {
                storage.register_boss(id);
            }
        }
        let calc = DpsCalculator::new(
            storage.clone(),
            Arc::new(SkillLookup::new()),
            npc,
            Arc::new(PingTracker::new()),
        );
        (storage, calc)
    }

    fn hit_at(s: &DataStorage, actor: i32, target: i32, dmg: i32, ts: i64) {
        let mut p = ParsedDamagePacket::new();
        p.set_actor_id(actor);
        p.set_target_id(target);
        p.set_skill_code(SKILL);
        p.set_damage(dmg);
        p.set_timestamp(ts);
        s.append_damage(p);
    }

    fn mine(calc: &mut DpsCalculator, mode: &str) -> f64 {
        calc.set_target_selection_mode(mode);
        calc.get_dps().map.get(&ME).map(|p| p.amount).unwrap_or(0.0)
    }

    fn hit_skill(s: &DataStorage, actor: i32, skill: i32, dmg: i32, ts: i64) {
        let mut p = ParsedDamagePacket::new();
        p.set_actor_id(actor);
        p.set_target_id(BOSS);
        p.set_skill_code(skill);
        p.set_damage(dmg);
        p.set_timestamp(ts);
        s.append_damage(p);
    }

    /// Sorcerer skills (Judge Urahum, history auto_59360): a rotation of 6, Fire Wall among them.
    const SORC: [i32; 6] = [15010000, 15020000, 15030000, 15050000, 15280000, 15390000];
    const FIRE_WALL: i32 = 15390000;
    const ASTRAEVIA: i32 = 13330;
    const WALL: i32 = 31315;

    fn rows(calc: &mut DpsCalculator) -> Vec<i32> {
        calc.set_target_selection_mode("bossTargets");
        let mut ids: Vec<i32> = calc.get_dps().map.keys().copied().collect();
        ids.sort();
        ids
    }

    #[test]
    fn a_placed_fire_wall_joins_its_sorcerer() {
        let (s, mut calc) = setup();
        let t = now() - 10_000;
        s.append_nickname_authoritative(ASTRAEVIA, "Astraevia");
        for (i, &sk) in SORC.iter().enumerate() {
            hit_skill(&s, ASTRAEVIA, sk, 1000, t + i as i64 * 100);
        }
        hit_skill(&s, WALL, FIRE_WALL, 45, t + 900); // the wall's own id, spawn missed
        hit_at(&s, ME, BOSS, 500, t + 950);
        assert_eq!(rows(&mut calc), vec![ME, ASTRAEVIA], "no sixth row for the wall");
    }

    #[test]
    fn a_second_real_sorcerer_keeps_its_row() {
        let (s, mut calc) = setup();
        let t = now() - 10_000;
        s.append_nickname_authoritative(ASTRAEVIA, "Astraevia");
        for (i, &sk) in SORC.iter().enumerate() {
            hit_skill(&s, ASTRAEVIA, sk, 1000, t + i as i64 * 100);
        }
        // Unnamed, two skills, one of them outside Astraevia's rotation: a player, not her wall.
        hit_skill(&s, WALL, FIRE_WALL, 800, t + 900);
        hit_skill(&s, WALL, 15040000, 800, t + 950);
        assert_eq!(rows(&mut calc), vec![ASTRAEVIA, WALL]);
    }

    #[test]
    fn your_unnamed_row_never_joins_a_teammate() {
        let (s, mut calc) = setup();
        let t = now() - 10_000;
        s.append_nickname_authoritative(ASTRAEVIA, "Astraevia");
        for (i, &sk) in SORC.iter().enumerate() {
            hit_skill(&s, ASTRAEVIA, sk, 1000, t + i as i64 * 100);
        }
        hit_skill(&s, ME, FIRE_WALL, 700, t + 900); // you, a Sorcerer too, one skill in so far
        assert_eq!(rows(&mut calc), vec![ME, ASTRAEVIA]);
    }

    /// Astraevia's rotation and her wall's tick, in a boss fight long enough to be saved.
    fn fire_wall_fight(s: &DataStorage, wall: i32) {
        let t = now() - 20_000;
        s.append_nickname_authoritative(ASTRAEVIA, "Astraevia");
        for (i, &sk) in SORC.iter().enumerate() {
            hit_skill(s, ASTRAEVIA, sk, 1000, t + i as i64 * 100);
        }
        hit_skill(s, wall, FIRE_WALL, 45, t + 900);
        hit_skill(s, ASTRAEVIA, SORC[0], 1000, t + 6_000);
    }

    fn ids(ids: impl Iterator<Item = i32>) -> Vec<i32> {
        let mut v: Vec<i32> = ids.collect::<HashSet<_>>().into_iter().collect();
        v.sort();
        v
    }

    #[test]
    fn a_placed_fire_wall_joins_its_sorcerer_in_details_and_history() {
        let (s, mut calc) = setup();
        fire_wall_fight(&s, WALL);
        let d = calc.get_target_details(BOSS, None);
        assert_eq!(ids(d.skills.iter().map(|k| k.actor_id)), vec![ASTRAEVIA]);
        let hers = calc.get_target_details(BOSS, Some(&[ASTRAEVIA]));
        assert_eq!(hers.skills.iter().map(|k| k.dmg).sum::<i32>(), 7045, "her wall's damage is hers");
        let ctx = calc.get_details_context();
        assert_eq!(ids(ctx.actors.iter().map(|a| a.actor_id)), vec![ASTRAEVIA]);
        assert_eq!(ids(ctx.targets[0].actor_damage.keys().copied()), vec![ASTRAEVIA]);
        let rec = calc.snapshot_boss_fights_force().into_iter().find(|r| r.mode == "boss").unwrap();
        assert_eq!(ids(rec.actors.iter().map(|a| a.actor_id)), vec![ASTRAEVIA]);
    }

    #[test]
    fn your_unnamed_row_keeps_its_details() {
        let (s, calc) = setup();
        fire_wall_fight(&s, ME); // you, a Sorcerer too, one skill in so far
        let d = calc.get_target_details(BOSS, None);
        assert_eq!(ids(d.skills.iter().map(|k| k.actor_id)), vec![ME, ASTRAEVIA]);
        assert_eq!(ids(calc.get_details_context().actors.iter().map(|a| a.actor_id)), vec![ME, ASTRAEVIA]);
    }

    #[test]
    fn an_old_record_hands_the_wall_to_its_sorcerer() {
        let (s, mut calc) = setup();
        fire_wall_fight(&s, WALL);
        let mut rec = calc.snapshot_boss_fights_force().into_iter().find(|r| r.mode == "boss").unwrap();
        // As saved before the details knew placed objects: the wall a row of its own.
        let mut tick = rec.details.skills.iter().find(|k| k.code == FIRE_WALL).unwrap().clone();
        let hers = tick.dmg;
        tick.actor_id = WALL;
        tick.dmg = 45;
        rec.details.skills.push(tick);
        let mut row = rec.actors.iter().find(|a| a.actor_id == ASTRAEVIA).unwrap().clone();
        row.actor_id = WALL;
        row.nickname = WALL.to_string();
        rec.actors.push(row);
        merge_placed_objects(&mut rec);
        assert_eq!(ids(rec.actors.iter().map(|a| a.actor_id)), vec![ASTRAEVIA]);
        let walls: Vec<(i32, i32)> = rec.details.skills.iter().filter(|k| k.code == FIRE_WALL).map(|k| (k.actor_id, k.dmg)).collect();
        assert_eq!(walls, vec![(ASTRAEVIA, hers + 45)]);
    }

    /// T8: hits of 1000, 2000, 3000 at 0, 3 and 6 s, read at 6 s → (2000 + 3000) / 5 s; 6 s later with no new damage
    /// (the cached snapshot) it falls to 0 while the average stays.
    #[test]
    fn last_5s_dps_is_the_window_and_falls_to_0_when_idle() {
        let (s, mut calc) = setup();
        calc.set_target_selection_mode("bossTargets");
        let t0 = now() - 6000;
        hit_at(&s, ME, BOSS, 1000, t0);
        hit_at(&s, ME, BOSS, 2000, t0 + 3000);
        hit_at(&s, ME, BOSS, 3000, t0 + 6000);
        let d = calc.get_dps();
        assert_eq!(d.map[&ME].dps_now, 1000.0);
        calc.now_ms = Some(|| now() + 6000);
        let d = calc.get_dps();
        assert_eq!(d.map[&ME].dps_now, 0.0, "idle: falls to 0, not frozen at the last value");
        assert_eq!(d.map[&ME].amount, 6000.0);
    }

    /// 3.2: kill estimate = boss HP over the group's last-5-s DPS; none when idle or the HP went up.
    #[test]
    fn boss_eta_from_recent_dps() {
        let (s, mut calc) = setup();
        calc.set_target_selection_mode("bossTargets");
        s.append_mob_hp(BOSS, 1_000_000);
        let t = now() - 1000;
        hit_at(&s, ME, BOSS, 5000, t);
        let d = calc.get_dps();
        assert_eq!(d.target_eta_ms, ((1_000_000 - 5000) as f64 * 1000.0 / 1000.0) as i64, "995k HP at 1k DPS");
        calc.now_ms = Some(|| now() + 10_000);
        assert_eq!(calc.get_dps().target_eta_ms, -1, "nobody hitting it now: no estimate");
    }

    /// 3.4 parity: per actor, the details panel's skills (the report and replay read the same) add up to the meter row,
    /// DoT ticks and multi-hits included, and the target's total is the sum of the rows.
    #[test]
    fn details_skills_add_up_to_the_meter_rows() {
        let (s, mut calc) = setup();
        calc.set_target_selection_mode("bossTargets");
        let t = now() - 20_000;
        let mut hit = |actor: i32, skill: i32, dmg: i32, at: i64, dot: bool, multi: (i32, i32)| {
            let mut p = ParsedDamagePacket::new();
            p.set_actor_id(actor);
            p.set_target_id(BOSS);
            p.set_skill_code(skill);
            p.set_damage(dmg);
            p.set_dot(dot);
            p.set_multi_hit_count(multi.0);
            p.set_multi_hit_damage(multi.1);
            p.set_timestamp(at);
            s.append_damage(p);
        };
        hit(ME, SKILL, 1000, t, false, (0, 0));
        hit(ME, SKILL, 1500, t + 1000, false, (3, 900));
        hit(ME, SKILL + 10, 200, t + 2000, true, (0, 0));
        hit(MATE, SKILL + 20, 700, t + 500, false, (0, 0));
        hit(MATE, SKILL + 20, 800, t + 3000, true, (0, 0));
        let rows = calc.get_dps().map;
        let details = calc.get_target_details(BOSS, None);
        for (&uid, row) in &rows {
            let skills: i64 = details.skills.iter().filter(|k| k.actor_id == uid).map(|k| k.dmg as i64).sum();
            assert_eq!(skills as f64, row.amount, "actor {uid}: skills vs meter row");
        }
        assert_eq!(rows.len(), 2);
        assert_eq!(details.total_target_damage as f64, rows.values().map(|r| r.amount).sum::<f64>());
    }

    /// The window holds only the last 5 s of hits however long the fight (it rides in the light snapshot).
    #[test]
    fn the_recent_window_stays_bounded() {
        let (s, _) = setup();
        let t0 = now() - 60_000;
        for i in 0..60 {
            hit_at(&s, ME, BOSS, 10, t0 + i * 1000);
        }
        let recent = &s.get_combat_snapshot_light()[&BOSS].actors[&ME].recent;
        assert_eq!(recent.len(), 5);
    }

    #[test]
    fn each_target_has_exactly_one_kind() {
        let (s, calc) = setup();
        hit_at(&s, ME, FOE, 1, now()); // FOE unknown yet
        let mob = s.get_mob_data();
        let pvp = HashSet::from([FOE]);
        assert_eq!(calc.target_kind(WOLF_A, &mob, &pvp), "pve");
        assert_eq!(calc.target_kind(BOSS, &mob, &pvp), "boss");
        assert_eq!(calc.target_kind(DUMMY, &mob, &pvp), "train");
        assert_eq!(calc.target_kind(FOE, &mob, &pvp), "pvp");
    }

    #[test]
    fn modes_are_exclusive() {
        let (s, mut calc) = setup();
        let t = now() - 60_000;
        hit_at(&s, ME, WOLF_A, 1000, t);
        assert_eq!(mine(&mut calc, "bossTargets"), 0.0, "a normal mob must not show in Boss");
        assert_eq!(mine(&mut calc, "pvpTargets"), 0.0);
        assert_eq!(mine(&mut calc, "pveTargets"), 1000.0);
        hit_at(&s, ME, DUMMY, 300, t + 1000);
        assert_eq!(mine(&mut calc, "bossTargets"), 0.0, "a training dummy is not a boss");
        assert_eq!(mine(&mut calc, "pveTargets"), 1300.0, "the dummy joins the PVE session");
        assert_eq!(mine(&mut calc, "dummyTargets"), 300.0, "Trainer: the dummy alone");
    }

    #[test]
    fn trainer_counts_a_dummy_whose_spawn_was_not_seen() {
        let (s, mut calc) = setup();
        let t = now() - 60_000;
        hit_at(&s, ME, WOLF_A, 1000, t); // a known normal mob stays out
        hit_at(&s, ME, 9001, 400, t + 1000); // no spawn seen: no code
        assert_eq!(mine(&mut calc, "dummyTargets"), 400.0);
    }

    #[test]
    fn pve_session_accumulates_across_mob_deaths() {
        let (s, mut calc) = setup();
        let t = now() - 60_000;
        hit_at(&s, ME, WOLF_A, 1000, t);
        s.mark_entity_dead(WOLF_A);
        hit_at(&s, ME, WOLF_B, 500, t + 20_000);
        assert_eq!(mine(&mut calc, "pveTargets"), 1500.0);
    }

    #[test]
    fn hitting_a_boss_keeps_the_pve_session() {
        let (s, mut calc) = setup();
        let t = now() - 60_000;
        hit_at(&s, ME, WOLF_A, 1000, t);
        hit_at(&s, ME, BOSS, 7000, t + 1000);
        assert_eq!(mine(&mut calc, "pveTargets"), 1000.0);
        assert_eq!(mine(&mut calc, "bossTargets"), 7000.0);
    }

    #[test]
    fn pve_session_restarts_after_long_idle() {
        let (s, mut calc) = setup();
        let t = now() - 20 * 60_000;
        hit_at(&s, ME, WOLF_A, 1000, t);
        hit_at(&s, ME, WOLF_B, 500, t + PVE_SESSION_IDLE_MS + 1);
        assert_eq!(mine(&mut calc, "pveTargets"), 500.0);
    }

    #[test]
    fn pve_battle_time_counts_only_active_combat() {
        let (s, mut calc) = setup();
        let t = now() - 5 * 60_000;
        hit_at(&s, ME, WOLF_A, 100, t);
        hit_at(&s, ME, WOLF_A, 100, t + 10_000);
        hit_at(&s, ME, WOLF_B, 100, t + 60_000);
        hit_at(&s, ME, WOLF_B, 100, t + 70_000);
        calc.set_target_selection_mode("pveTargets");
        assert_eq!(calc.get_dps().battle_time, 20_000);
    }

    #[test]
    fn reports_the_kind_being_recorded() {
        let (s, mut calc) = setup();
        calc.set_target_selection_mode("bossTargets");
        hit_at(&s, ME, WOLF_A, 100, now());
        let d = calc.get_dps();
        assert_eq!(d.recording_kind, "pve");
        assert_eq!(d.recording_name, "Wolf");
    }

    /// The gauge's own packets carry no damage, so the cached snapshot must not
    /// hide them (the 2026-10-11 log: the gauge appeared 0.5 s late).
    #[test]
    fn stagger_updates_without_new_damage() {
        let (s, mut calc) = setup();
        calc.set_target_selection_mode("bossTargets");
        hit_at(&s, ME, BOSS, 100, now());
        assert_eq!(calc.get_dps().target_stagger, None);
        s.set_stagger(BOSS, 30, 40);
        assert_eq!(calc.get_dps().target_stagger.map(|g| g.cur), Some(30));
        s.break_stagger(BOSS);
        assert_eq!(calc.get_dps().target_stagger.map(|g| g.broken), Some(true));
    }

    #[test]
    fn heals_received_split_self_and_others() {
        let (s, mut calc) = setup();
        s.append_nickname_authoritative(MATE, "Mate");
        hit_at(&s, MATE, WOLF_A, 10, now()); // MATE known player
        hit_at(&s, ME, WOLF_A, 10, now());
        s.append_heal(MATE, ME, 17_000_000, 400, true); // HoT from a mate
        s.append_heal(ME, ME, 17_000_000, 100, false); // self heal
        let mut ls = ParsedDamagePacket::new(); // life steal on a hit
        ls.set_actor_id(ME);
        ls.set_target_id(WOLF_A);
        ls.set_skill_code(SKILL);
        ls.set_damage(10);
        ls.set_heal_amount(50);
        s.append_damage(ls);
        calc.set_target_selection_mode("pveTargets");
        let d = calc.get_dps();
        let me = d.heals.iter().find(|h| h.id == ME).expect("heal row for me");
        assert_eq!(me.from_self, 150);
        assert_eq!(me.from_others, 400);
    }

    /// Healing done lands on the healer's row; a healer who dealt no damage
    /// still gets one, its job read from the heal skill.
    #[test]
    fn healing_done_is_counted_per_healer() {
        let (s, mut calc) = setup();
        s.append_nickname_authoritative(MATE, "Mate");
        let t = now() - 30_000;
        hit_at(&s, ME, WOLF_A, 100, t);
        hit_at(&s, ME, WOLF_A, 100, t + 10_000);
        s.append_heal(ME, ME, 17_010_000, 100, false);
        s.append_heal(MATE, ME, 17_010_000, 400, false);
        s.append_heal(MATE, ME, 17_010_000, 600, true);
        calc.set_target_selection_mode("pveTargets");
        let d = calc.get_dps();
        assert_eq!(d.map[&ME].heal_done, 100);
        assert_eq!(d.map[&ME].hps, 10.0, "100 healed over 10 s");
        let mate = &d.map[&MATE];
        assert_eq!(mate.heal_done, 1000);
        assert_eq!(mate.amount, 0.0);
        assert!(!mate.job.is_empty());
    }

    #[test]
    fn mob_hits_taken_are_counted_per_player_for_aggro() {
        let (s, mut calc) = setup();
        s.append_nickname_authoritative(MATE, "Mate");
        let t = now() - 30_000;
        hit_at(&s, ME, WOLF_A, 100, t);
        hit_at(&s, MATE, WOLF_A, 100, t);
        for _ in 0..3 {
            let mut p = ParsedDamagePacket::new();
            p.set_actor_id(WOLF_A);
            p.set_target_id(MATE);
            p.set_skill_code(MOB_SKILL);
            p.set_damage(250);
            s.append_damage(p);
        }
        calc.set_target_selection_mode("pveTargets");
        let d = calc.get_dps();
        assert_eq!(d.map[&MATE].hits_taken, 3);
        assert_eq!(d.map[&MATE].damage_taken, 750);
        assert_eq!(d.map[&ME].hits_taken, 0);
    }

    #[test]
    fn a_player_death_keeps_its_killing_blow() {
        let (s, mut calc) = setup();
        let t = now() - 30_000;
        hit_at(&s, ME, WOLF_A, 100, t);
        let mut p = ParsedDamagePacket::new();
        p.set_actor_id(WOLF_A);
        p.set_target_id(ME);
        p.set_skill_code(MOB_SKILL);
        p.set_damage(900);
        s.append_damage(p);
        s.mark_entity_dead(WOLF_B); // a mob's death is not a player's
        s.mark_entity_dead(ME);
        let deaths = s.get_deaths();
        assert_eq!(deaths.len(), 1);
        assert_eq!((deaths[0].actor_id, deaths[0].killer_id, deaths[0].skill_code, deaths[0].damage), (ME, WOLF_A, MOB_SKILL, 900));
        calc.set_target_selection_mode("pveTargets");
        assert_eq!(calc.get_dps().map[&ME].deaths, 1);
    }

    /// Klaw 2920973: a 180k-HP add of Devouring Klawfly that the NPC data flags isBoss. Hitting it must not take
    /// the Boss view off the boss, nor be saved as a boss fight of its own (25 of them in the history).
    #[test]
    fn the_klaw_add_is_not_a_boss() {
        const KLAW: i32 = 6002;
        let (s, mut calc) = setup();
        s.append_mob(KLAW, 2920973);
        if calc.npc_lookup.is_boss(2920973) {
            s.register_boss(KLAW); // what stream_processor does at spawn
        }
        let t = now() - 60_000;
        for k in 0..6 {
            hit_at(&s, ME, BOSS, 1000, t + k * 1000);
            hit_at(&s, ME, KLAW, 500, t + k * 1000 + 500);
        }
        assert_eq!(calc.target_kind(KLAW, &s.get_mob_data(), &HashSet::new()), "pve");
        calc.set_target_selection_mode("bossTargets");
        let d = calc.get_dps();
        assert_eq!(d.target_id, BOSS, "the Boss view stays on the boss");
        assert_eq!(d.map[&ME].amount, 6000.0, "the add's damage is not boss damage");
        let recs = calc.snapshot_boss_fights_force();
        assert!(!recs.iter().any(|r| r.mob_code == 2920973 && r.mode == "boss"), "no boss record for the add");
    }

    /// A wipe on a boss that stays: dying and coming back after a pause starts the numbers over (and the death count
    /// of the failed pull with them); a death with no pause, or a pause with no death, is the same pull.
    #[test]
    fn a_boss_attempted_again_after_a_death_starts_over() {
        let (s, mut calc) = setup();
        let t = now() - 120_000;
        for k in 0..5 {
            hit_at(&s, ME, BOSS, 100, t + k * 1000);
        }
        assert_eq!(mine(&mut calc, "bossTargets"), 500.0);
        s.mark_entity_dead(ME);
        hit_at(&s, ME, BOSS, 100, t + 4_000 + 5_000); // back within 5 s: a mate kept it busy, same pull
        assert_eq!(mine(&mut calc, "bossTargets"), 600.0);
        hit_at(&s, ME, BOSS, 100, t + 9_000 + 15_000); // the death is behind us, no new one: still the same pull
        assert_eq!(mine(&mut calc, "bossTargets"), 700.0);
        s.mark_entity_dead(WOLF_A); // a mob's death is nobody's wipe
        s.append_nickname_authoritative(MATE, "Mate");
        hit_at(&s, MATE, BOSS, 0, t + 24_000);
        s.mark_entity_dead(MATE); // nor a mate's: only yours is
        hit_at(&s, ME, BOSS, 100, t + 24_000 + 15_000);
        assert_eq!(mine(&mut calc, "bossTargets"), 800.0);
        std::thread::sleep(std::time::Duration::from_millis(3_100)); // a second death, 3 s past the first one
        s.append_heal(ME, ME, 1234, 500, false);
        assert!(!s.get_heal_snapshot().is_empty());
        s.mark_entity_dead(ME);
        hit_at(&s, ME, BOSS, 100, now() + 1_000); // deaths are stamped by the clock, so is this hit
        calc.set_target_selection_mode("bossTargets");
        let d = calc.get_dps();
        assert_eq!(d.map[&ME].amount, 100.0);
        assert_eq!(d.map[&ME].deaths, 0, "the failed pull's death is not this attempt's");
        assert!(s.get_heal_snapshot().is_empty(), "the failed pull's heals start over too");
        assert!(s.get_heals_received().is_empty());
        // The new pull heals and kills the boss before the save: the failed pull keeps its own heals and is no kill.
        s.append_heal(ME, ME, 1234, 777, false);
        s.mark_entity_dead(BOSS);
        let recs = calc.snapshot_boss_fights_force();
        let failed = recs.iter().find(|r| r.mode == "boss" && r.total_damage == 800).expect("the failed pull is saved whole");
        assert_eq!(failed.details.heal_skills.iter().map(|h| h.dmg).sum::<i32>(), 500);
        assert_eq!(failed.killed, Some(false));
    }

    /// Ludra's intermissions: you die and nobody can hit the boss for 20 s, but its live HP says it was never reset, so
    /// it is the same pull; a boss never hurt is not reset by a slow start either. Back at full HP with nobody hitting it
    /// (the whole party wiped), the pull ends even if you lived, and its spawn seen again is such a reading.
    #[test]
    fn a_boss_with_live_hp_starts_over_only_when_healed_back() {
        let (s, mut calc) = setup();
        s.append_mob_hp(BOSS, 1_000_000);
        let t = now() - 120_000;
        s.set_mob_current_hp_at(BOSS, 1_000_000, t);
        hit_at(&s, ME, BOSS, 100, t);
        s.mark_entity_dead_at(ME, t + 1_000);
        hit_at(&s, ME, BOSS, 100, t + 25_000);
        assert_eq!(mine(&mut calc, "bossTargets"), 200.0, "never hurt: a slow start is the same pull");
        s.set_mob_current_hp_at(BOSS, 550_000, t + 26_000);
        s.mark_entity_dead_at(ME, t + 27_000);
        hit_at(&s, ME, BOSS, 100, t + 50_000);
        assert_eq!(mine(&mut calc, "bossTargets"), 300.0, "the intermission is the same pull");
        s.set_mob_current_hp_at(BOSS, 990_000, t + 51_000);
        assert_eq!(mine(&mut calc, "bossTargets"), 300.0, "a heal while it is hit is no reset");
        s.set_mob_current_hp_at(BOSS, 550_000, t + 52_000);
        s.set_mob_current_hp_at(BOSS, 1_000_000, t + 60_000);
        hit_at(&s, ME, BOSS, 100, t + 70_000);
        assert_eq!(mine(&mut calc, "bossTargets"), 100.0, "healed back to full: a new attempt");
        assert_eq!(s.take_wiped_attempts().len(), 1);
    }

    #[test]
    fn saved_fights_carry_their_mode() {
        let (s, mut calc) = setup();
        let t = now() - 60_000;
        for k in 0..7 {
            hit_at(&s, ME, BOSS, 100, t + k * 1000);
            hit_at(&s, ME, WOLF_A, 10, t + k * 1000);
            hit_at(&s, ME, DUMMY, 5, t + k * 1000);
        }
        let recs = calc.snapshot_boss_fights_force();
        let mode_of = |m: &str| recs.iter().find(|r| r.mode == m).map(|r| r.total_damage);
        assert_eq!(mode_of("boss"), Some(700));
        assert_eq!(mode_of("train"), Some(35), "a dummy test is its own fight");
        assert!(recs.iter().any(|r| r.mode == "train" && r.is_train));
        assert_eq!(mode_of("pve"), Some(70));
    }

    #[test]
    fn a_party_dummy_test_is_one_fight_with_everyone() {
        let (s, mut calc) = setup();
        s.append_nickname_authoritative(MATE, "Mate");
        s.append_mob(7002, 2300229); // the dummy next to yours
        let t = now() - 60_000;
        for k in 0..7 {
            hit_at(&s, ME, DUMMY, 100, t + k * 1000);
            hit_at(&s, MATE, 7002, 50, t + k * 1000);
        }
        let recs = calc.snapshot_boss_fights_force();
        let train: Vec<_> = recs.iter().filter(|r| r.mode == "train").collect();
        assert_eq!(train.len(), 1);
        assert_eq!(train[0].total_damage, 1050);
        let ids: HashSet<i32> = train[0].actors.iter().map(|a| a.actor_id).collect();
        assert!(ids.contains(&ME) && ids.contains(&MATE));
    }

    #[test]
    fn multi_target_details_merge_the_mode_targets() {
        let (s, mut calc) = setup();
        let t = now() - 60_000;
        hit_at(&s, ME, WOLF_A, 1000, t);
        hit_at(&s, ME, WOLF_B, 500, t + 1000);
        calc.set_target_selection_mode("pveTargets");
        calc.get_dps();
        let d = calc.get_target_details(0, Some(&[ME]));
        assert_eq!(d.skills.iter().map(|s| s.dmg).sum::<i32>(), 1500);
    }

    /// Solo there is no party roster: your row takes your own record's combat power, a stranger's stays 0.
    #[test]
    fn solo_your_row_shows_your_own_combat_power() {
        let (s, mut calc) = setup();
        let t = now() - 10_000;
        crate::capture::equip_parser::set_power(912, 52553);
        hit_at(&s, ME, BOSS, 1000, t);
        hit_skill(&s, ASTRAEVIA, SORC[0], 1000, t + 100);
        s.append_nickname_authoritative(ASTRAEVIA, "Astraevia");
        calc.set_target_selection_mode("bossTargets");
        let dps = calc.get_dps();
        // Earlier tests may have left an exact current value: the row shows what the record holds now.
        let own = crate::capture::equip_parser::snapshot();
        assert_eq!(dps.map[&ME].combat_power, own.combat_power_now.or(own.combat_power).unwrap() as i64);
        assert!(dps.map[&ME].combat_power > 0);
        assert_eq!(dps.map[&ASTRAEVIA].combat_power, 0);
    }
    #[test]
    fn a_boss_hit_again_after_its_save_is_saved_whole() {
        // packets_20261202_162614 16:52: Talisra hit 11 s, 27 s without a hit (saved as ended at 10 s), then
        // killed in 28 s. The ended mark kept the kill out of the history: 2 M of its 20 M saved.
        let (s, mut calc) = setup();
        let t = now() - 60_000;
        hit_at(&s, ME, BOSS, 1_000, t);
        hit_at(&s, ME, BOSS, 1_000, t + 11_000);
        let first = calc.snapshot_boss_fights();
        assert_eq!(first.iter().filter(|r| r.target_id == BOSS).map(|r| r.total_damage).collect::<Vec<_>>(), vec![2_000]);
        assert!(calc.snapshot_boss_fights().iter().all(|r| r.target_id != BOSS), "saved once while nothing changes");
        hit_at(&s, ME, BOSS, 18_000, t + 38_000);
        let again: Vec<_> = calc.snapshot_boss_fights().into_iter().filter(|r| r.target_id == BOSS).collect();
        assert_eq!(again.len(), 1);
        assert_eq!((again[0].id.clone(), again[0].total_damage), (first[0].id.clone(), 20_000), "same record, whole fight");
    }

}
