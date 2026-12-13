use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use super::analyzed_skill::AnalyzedSkill;
use super::damage_packet::ParsedDamagePacket;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonalData {
    pub job: String,
    pub dps: f64,
    pub amount: f64,
    pub damage_contribution: f64,
    #[serde(skip)]
    pub analyzed_data: HashMap<i32, AnalyzedSkill>,
    pub nickname: String,
    /// Combat power from the party roster packet, or 0 when this player isn't in
    /// your party (the roster is the only source, so non-party players have none).
    pub combat_power: i64,
    /// Hits and damage this player took from the mobs of the viewed mode. Mobs
    /// attack whoever holds their aggro, so this is the observed aggro signal.
    pub hits_taken: i32,
    pub damage_taken: i64,
    /// Healing this player (and their summons) did since the last reset, any
    /// target; `hps` is it over the view's battle time, like `dps`.
    pub heal_done: i64,
    pub hps: f64,
    /// Times this player died since the last reset (the meter's deaths column).
    pub deaths: i32,
    /// Damage in the last 5 s over 5 s, on the same targets as `dps` (the meter's "last 5 s" switch); 0 once idle.
    pub dps_now: f64,
    /// The hits behind `dps_now`: (time, damage), recomputed on every read (DpsCalculator::get_dps).
    #[serde(skip)]
    pub recent: Vec<(i64, i64)>,
}

impl PersonalData {
    pub fn new(nickname: String) -> Self {
        Self {
            job: String::new(),
            dps: 0.0,
            amount: 0.0,
            damage_contribution: 0.0,
            analyzed_data: HashMap::new(),
            nickname,
            combat_power: 0,
            hits_taken: 0,
            damage_taken: 0,
            heal_done: 0,
            hps: 0.0,
            deaths: 0,
            dps_now: 0.0,
            recent: Vec::new(),
        }
    }

    pub fn with_job(nickname: String, job: String) -> Self {
        Self {
            job,
            dps: 0.0,
            amount: 0.0,
            damage_contribution: 0.0,
            analyzed_data: HashMap::new(),
            nickname,
            combat_power: 0,
            hits_taken: 0,
            damage_taken: 0,
            heal_done: 0,
            hps: 0.0,
            deaths: 0,
            dps_now: 0.0,
            recent: Vec::new(),
        }
    }

    pub fn process_pdp(&mut self, pdp: &ParsedDamagePacket, skill_name: &str) {
        self.amount += pdp.total_damage() as f64;
        let skill_code = pdp.skill_code();
        let skill = self.analyzed_data.entry(skill_code).or_insert_with(|| {
            AnalyzedSkill::new(skill_code, skill_name.to_string())
        });
        skill.process_pdp(pdp);
    }

    pub fn merge_from(&mut self, other: &PersonalData) {
        self.amount += other.amount;
        self.recent.extend_from_slice(&other.recent);
        for (skill_code, other_skill) in &other.analyzed_data {
            let existing = self.analyzed_data.entry(*skill_code).or_insert_with(|| {
                AnalyzedSkill::new(*skill_code, other_skill.skill_name.clone())
            });
            existing.merge_from(other_skill);
        }
    }
}
