use serde::{Deserialize, Serialize};

use super::details_context::{DetailsActorSummary, TargetDetailsResponse};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FightRecord {
    pub id: String,
    /// Display name (for backward compat). New files also have mob_code for i18n resolution.
    pub boss_name: String,
    pub target_id: i32,
    pub start_time_ms: i64,
    pub duration_ms: i64,
    pub total_damage: i32,
    /// Job class prefix IDs (e.g. [11, 14, 17]) for language-independent storage.
    pub jobs: Vec<String>,
    /// Job class prefix IDs for i18n resolution (new field).
    #[serde(default)]
    pub job_ids: Vec<i32>,
    pub details: TargetDetailsResponse,
    pub actors: Vec<DetailsActorSummary>,
    #[serde(default)]
    pub is_train: bool,
    #[serde(default)]
    pub app_version: String,
    /// NPC mob type code for i18n boss name resolution (new field).
    #[serde(default)]
    pub mob_code: i32,
    /// Meter mode the fight belongs to: "boss" / "train" / "pve" / "pvp".
    /// Empty on records saved before modes existed (boss, or train if is_train).
    #[serde(default)]
    pub mode: String,
    /// Boss fights: whether the game reported the boss's death (kill vs wipe, for the rankings).
    /// None on other modes and on records saved before it existed: never written as false, so the
    /// server can still judge those by boss HP.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub killed: Option<bool>,
    /// Players who died during the fight, in order. Empty on records saved before 0.5.64 (deaths were not kept).
    #[serde(default)]
    pub deaths: Vec<FightDeath>,
    /// Where the fight's players and its boss moved, for the spatial replay. Kept on this PC only: never uploaded
    /// (`pm_account::log_body`). Empty on records saved before 0.99.1.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub track: Vec<FightTrack>,
    /// The map the fight was on (the zone frame's map id), for drawing the replay on the dungeon's map.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub map: Option<u32>,
    /// What the boss did on the ground (its facing, casts, markers, mechanic objects, Colours teams), for the replay.
    /// Kept on this PC only like `track`: never uploaded. None on records saved before 0.99.2 and on fights without any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scene: Option<FightScene>,
}

/// A boss fight's mechanics, times in ms from the fight's start, positions in cm (`combat::boss_scene`).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FightScene {
    /// The boss's facing on each turn: [ms, degrees (atan2 of south and east)].
    #[serde(default)]
    pub headings: Vec<[i32; 2]>,
    /// Casts the boss and its objects announced: [ms, caster, skill, cast ms, target].
    #[serde(default)]
    pub casts: Vec<[i32; 5]>,
    /// Ground markers: [ms, skill, x, y, ms to the hit].
    #[serde(default)]
    pub marks: Vec<[i32; 5]>,
    /// Mechanic objects: [ms it came, ms it went (-1: still there), code, x, y, heading].
    #[serde(default)]
    pub objects: Vec<[i32; 6]>,
    /// Colours teams on each change: [ms, player, 1 red / 2 blue].
    #[serde(default)]
    pub teams: Vec<[i32; 3]>,
    /// The boss's current HP read from the game: [ms, HP], on each change at most every `HP_STEP_MS`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub boss_hp: Vec<[i32; 2]>,
    /// Hits the players took from mobs: [ms, player, damage, skill].
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub taken: Vec<[i32; 4]>,
    /// Effects on the players that a mechanic keeps (Rahu's bomb): [ms, player, skill, duration ms].
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub debuffs: Vec<[i32; 4]>,
    /// The names of the skills in `casts` and `taken`, by code (filled when the fight is saved).
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub names: std::collections::BTreeMap<i32, String>,
}

/// One entity's moves in a fight: `points` are [ms from the fight's start, x cm, y cm], oldest first, the first one
/// where it stood at the start; `jumps` the indexes of the points reached by a teleport (drawn as a jump, not a slide).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FightTrack {
    pub actor_id: i32,
    pub points: Vec<[i32; 3]>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub jumps: Vec<u32>,
}

/// A player's death in a fight: when (ms from the fight's start) and the killing blow, as far as the meter saw it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FightDeath {
    pub actor_id: i32,
    pub at_ms: i64,
    /// The mob that landed the last hit ("" when none was seen), its skill (code and name) and damage.
    pub killer: String,
    pub skill_code: i32,
    pub skill: String,
    pub damage: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FightSummary {
    pub id: String,
    pub boss_name: String,
    pub target_id: i32,
    pub start_time_ms: i64,
    pub duration_ms: i64,
    pub total_damage: i32,
    pub jobs: Vec<String>,
    #[serde(default)]
    pub job_ids: Vec<i32>,
    #[serde(default)]
    pub is_train: bool,
    #[serde(default)]
    pub is_live: bool,
    #[serde(default)]
    pub app_version: String,
    #[serde(default)]
    pub mob_code: i32,
    /// Meter mode the fight belongs to: "boss" / "train" / "pve" / "pvp".
    /// Empty on records saved before modes existed (boss, or train if is_train).
    #[serde(default)]
    pub mode: String,
    /// Boss fights: the game reported the boss's death (see FightRecord). Feeds the field boss respawns.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub killed: Option<bool>,
}
