use std::collections::HashSet;
use std::sync::Arc;

use lz4_flex::decompress;

use crate::combat::data_storage::DataStorage;
use crate::entity::damage_packet::ParsedDamagePacket;
use crate::entity::special_damage::SpecialDamage;
use crate::i18n::lookup::{NpcLookup, SkillLookup};

/// VarInt decode result.
#[derive(Debug, Clone, Copy)]
pub struct VarIntResult {
    pub value: i32,
    pub length: i32,
}

impl VarIntResult {
    pub fn invalid() -> Self {
        Self { value: -1, length: -1 }
    }
}

/// Context for resolving a compact skill aggregation packet.
#[derive(Debug, Clone)]
struct PendingCompactSkillContext {
    actor_id: i32,
    skill_raw: i32,
}

/// Bounded LRU set for deduplication.
struct BoundedHashSet {
    set: Vec<String>,
    max_size: usize,
}

impl BoundedHashSet {
    fn new(max_size: usize) -> Self {
        Self {
            set: Vec::new(),
            max_size,
        }
    }

    fn contains(&self, key: &str) -> bool {
        self.set.iter().any(|s| s == key)
    }

    fn insert(&mut self, key: String) -> bool {
        if self.contains(&key) {
            return false;
        }
        if self.set.len() >= self.max_size {
            self.set.remove(0);
        }
        self.set.push(key);
        true
    }
}

/// The core binary protocol parser for AION 2 game packets.
/// Ported exactly from Kotlin StreamProcessor.
pub struct StreamProcessor {
    data_storage: Arc<DataStorage>,
    skill_lookup: Arc<SkillLookup>,
    npc_lookup: Arc<NpcLookup>,
    seen_embedded_hexes: BoundedHashSet,
    dot_damage_skill_ids: HashSet<i32>,
    pending_compact_skill_context: Option<PendingCompactSkillContext>,
    /// When set, override the timestamp on all created packets (for replay mode).
    override_timestamp: Option<i64>,
}

impl StreamProcessor {
    pub fn new(data_storage: Arc<DataStorage>, skill_lookup: Arc<SkillLookup>, npc_lookup: Arc<NpcLookup>) -> Self {
        Self {
            data_storage,
            skill_lookup,
            npc_lookup,
            seen_embedded_hexes: BoundedHashSet::new(16_384),
            dot_damage_skill_ids: HashSet::new(), // loaded lazily
            pending_compact_skill_context: None,
            override_timestamp: None,
        }
    }

    pub fn set_dot_skill_ids(&mut self, ids: HashSet<i32>) {
        self.dot_damage_skill_ids = ids;
    }

    /// Set an override timestamp for all packets created by this processor.
    /// Used in replay mode to use capture-time timestamps instead of wall clock.
    pub fn set_override_timestamp(&mut self, ts: Option<i64>) {
        self.override_timestamp = ts;
    }

    /// The time of the packet being parsed: the override when replaying, else now.
    fn packet_time(&self) -> i64 {
        self.override_timestamp.unwrap_or_else(crate::combat::data_storage::now_ms)
    }

    /// Parse as many complete packets as possible from the buffer.
    /// Returns the number of bytes consumed.
    pub fn consume_stream(&mut self, buffer: &[u8]) -> usize {
        let mut offset = 0;

        while offset < buffer.len() {
            // 1. Skip zero padding
            if buffer[offset] == 0x00 {
                offset += 1;
                continue;
            }

            let length_info = read_varint(buffer, offset);
            if length_info.length <= 0 || length_info.value <= 0 {
                if offset + 5 > buffer.len() {
                    break;
                }
                offset += 1;
                continue;
            }

            // 2. AION 2 quirk: the length counts 4 bytes more than the packet
            // minus its own varint (`length - 3` held only for a 1-byte varint,
            // so every packet of 128+ bytes was cut one byte short and the
            // next one misframed: 121052 log, 5914 -> 6318 packets).
            let total_packet_bytes = packet_size(length_info);

            // Resync on invalid sizes
            if total_packet_bytes == 0 || total_packet_bytes > 65535 {
                offset += 1;
                continue;
            }

            // 3. TCP fragmentation check (anti-stall gate). A compressed bundle (FF FF after the length) is a real
            // packet whatever its size: the inventory sent on entering the world is one of 16-17 KB, split over
            // several segments (packets_20261011_183820), and skipping it lost the worn equipment.
            if offset + total_packet_bytes > buffer.len() {
                let marker = offset + length_info.length as usize;
                let bundle = buffer.get(marker..marker + 2).is_none_or(|m| m == [0xFF, 0xFF]);
                if total_packet_bytes > 16384 && !bundle {
                    offset += 1;
                    continue;
                }
                break; // Legitimate fragment
            }

            // 4. Check for FF FF compressed bundle
            let payload_start = length_info.length as usize;
            let is_bundle = offset + total_packet_bytes <= buffer.len()
                && payload_start + 1 < total_packet_bytes
                && buffer[offset + payload_start] == 0xFF
                && buffer[offset + payload_start + 1] == 0xFF;

            if is_bundle {
                self.unwrap_bundle(&buffer[offset + payload_start..offset + total_packet_bytes]);
            } else {
                self.parse_perfect_packet(&buffer[offset..offset + total_packet_bytes]);
            }
            offset += total_packet_bytes;
        }

        // Scan for embedded 04 8D ownership sub-packets
        if buffer.len() >= 4 {
            self.scan_for_embedded_04_8d(buffer);
            self.scan_for_entity_hp(buffer);
        }

        // Scan for embedded spawn opcodes (40/41/44/45 36) in the raw buffer.
        // The bundle path does this on the decompressed stream (see unwrap_bundle),
        // but standalone (non-bundle) packets never got this scan — so player-spawn
        // names (45 36) that sit mid-packet, rather than at the packet front where
        // parse_summon_packet looks, were never extracted. This is why party members
        // announced only via a mid-packet 45 36 stayed unnamed (#id) while the local
        // player resolved through other anchors.
        if buffer.len() >= 6 {
            self.scan_for_embedded_40_36(buffer);
        }

        // Bind the local player from the account character-select list, which
        // arrives as plaintext (uncompressed) and can land in a standalone packet.
        self.scan_char_list_self(buffer);
        // Mask-driven id↔name records of other players (44/45 36). The self record (33 36) is read per
        // packet (parse_self_record).
        self.scan_masked_identity(buffer);
        // Party roster (names, levels, gear score, combat power).
        self.scan_party_roster(buffer);

        offset
    }

    fn unwrap_bundle(&mut self, payload: &[u8]) {
        // payload starts at FF FF
        // Format: FF FF (2) + decompressed_size (4 LE) + LZ4 compressed data
        if payload.len() < 7 {
            return;
        }

        let decompressed_size = u32::from_le_bytes([
            payload[2], payload[3], payload[4], payload[5],
        ]) as usize;

        if decompressed_size == 0 || decompressed_size > 1_000_000 {
            return;
        }

        let compressed = &payload[6..];
        let decompressed = match decompress(compressed, decompressed_size) {
            Ok(d) => d,
            Err(_) => return,
        };

        // Walk decompressed data as varint-framed inner packets
        self.pending_compact_skill_context = None;
        let mut offset = 0;

        while offset < decompressed.len() {
            if decompressed[offset] == 0x00 {
                offset += 1;
                continue;
            }

            let length_info = read_varint(&decompressed, offset);
            if length_info.length <= 0 || length_info.value <= 0 {
                break;
            }

            let inner_total_bytes = packet_size(length_info);
            if inner_total_bytes == 0 {
                offset += 1;
                continue;
            }

            let inner_packet_end = offset + inner_total_bytes;
            if inner_packet_end > decompressed.len() {
                break;
            }

            let inner_packet = &decompressed[offset..inner_packet_end];

            // Check for nested FF-FF bundle
            let inner_payload_start = length_info.length as usize;
            let is_nested_bundle = inner_packet.len() > inner_payload_start + 1
                && inner_packet[inner_payload_start] == 0xFF
                && inner_packet[inner_payload_start + 1] == 0xFF;

            if is_nested_bundle {
                let nested_payload = &inner_packet[inner_payload_start..];
                self.unwrap_bundle(nested_payload);
            } else {
                if let Some(ctx) = self.extract_pending_compact_skill_context(inner_packet) {
                    self.pending_compact_skill_context = Some(ctx);
                }
                self.parse_perfect_packet(inner_packet);
            }

            offset += inner_total_bytes;
        }

        // Scan for embedded 04 8D and 40 36 in decompressed data
        self.scan_for_embedded_04_8d(&decompressed);
        self.scan_for_entity_hp(&decompressed);
        self.scan_for_embedded_40_36(&decompressed);
        self.scan_char_list_self(&decompressed);
        self.scan_masked_identity(&decompressed);
        self.scan_party_roster(&decompressed);

        self.pending_compact_skill_context = None;
    }

    fn parse_perfect_packet(&mut self, packet: &[u8]) -> bool {
        if packet.len() < 3 {
            return false;
        }

        self.parse_self_record(packet);
        self.parse_battle_team(packet);
        let parsed_damage = self.parsing_damage(packet, true, false);
        let parsed_ownership = self.parse_summon_ownership_packet(packet);
        let parsed_summon = self.parse_summon_packet(packet);
        let parsed_name = self.parse_actor_name_binding_rules(packet)
            || self.parse_loot_attribution_actor_name(packet)
            || self.parsing_nickname(packet);
        let parsed_hp = self.parse_hp_mp_update_packet(packet);
        self.parse_death_packet(packet);
        self.parse_zone_change_packet(packet);
        self.parse_own_position(packet);
        self.parse_boss_scene(packet);
        self.parse_hidden_cube(packet);
        self.parse_stagger_packet(packet);
        super::equip_parser::parse(packet);
        super::counters::parse(packet);

        if !parsed_damage && !parsed_name && !parsed_summon && !parsed_ownership && !parsed_hp {
            self.parse_dot_packet(packet);
        }

        parsed_damage || parsed_name
    }

    // ===== ZONE CHANGE (23 36) =====

    /// Self/world teleport packet: `<len varint> 23 36 <entity_id varint = 0> <x><y><z> ...`.
    /// This fires once on entering a zone/instance (the local player is teleported in)
    /// and not during combat, so it drives a combat reset — the actual reset is gated
    /// by a lull + debounce in `note_zone_change`, so an in-combat teleport (a boss
    /// knockback/pull) never wipes an active fight. The June 2026 +1 opcode shift moved
    /// the spawn/death family but this position opcode (0x23) is unaffected.
    fn parse_zone_change_packet(&self, packet: &[u8]) {
        let length_info = read_varint(packet, 0);
        if length_info.length < 0 {
            return;
        }
        let offset = length_info.length as usize;
        if offset + 2 >= packet.len() {
            return;
        }
        if packet[offset] != 0x23 || packet[offset + 1] != 0x36 {
            return;
        }
        // entity id 0 == the local player being teleported (a zone load), as opposed
        // to another entity's routine position update.
        if packet[offset + 2] != 0x00 {
            return;
        }
        self.data_storage.note_zone_change();
    }

    // ===== OWN POSITION (23 36 / 21 36 / 02 38 / 2A 38 / 3C 37) =====

    /// Where the local player is and where they aim, for the minimap and the cube guide. The client's own movement is
    /// encrypted, so nothing comes while walking or flying (packets_20261019_101654: 20 s of walking, no record); the
    /// position comes with
    /// - a teleport `23 36 00` (x y z f32 at body +6) and the zone frame `21 36` (x y z at body +16) of each zone load;
    /// - each of their casts `02 38 <caster varint> 00 <skill u32> <seq u8> <02|00> <target varint> <heading f32>
    ///   [<x> <y> <z> with 02]`: the heading is where they aim (degrees, atan2 of south and east); the dash carries
    ///   its direction ×100 in place of x y z (packets_20261024_122715), never a position;
    /// - each effect they cause `2a 38 <target varint> <2 bytes> <seq varint> <20 bytes> <caster varint> ... <x> <y> <z>`
    ///   (the caster's position, last): buffs, heals and the dash of a caster with no target;
    /// - their position record `3c 37 <entity varint> 03 <x> <y> <z>`.
    ///
    /// `2b 38` (effect ticks) repeats the position of the `2a 38` it ticks for, stale by up to 18 m: not read.
    /// Layouts: docs/protocol/position-frames.md, checked on packets_20261024_122715
    /// and packets_20261019_155400. The map comes with the zone frame: `21 36 <4 bytes> <map id u32>` (no capture holds
    /// the `02 40 <map id u32> 00 01` read before, so the map and the zone load's cube reset never came).
    ///
    /// The same records, and the movement of the others, place every player and boss for the spatial replay
    /// (`note_track`; layouts measured on packets_20261212_220332, docs/fix/REPLAY-posizioni.md), `<ent>` a varint of
    /// length l, offsets after it:
    /// - `1a 37 <ent> 00 00 <x y z>`, `1b 37` / `1c 37 <ent> 05 03 <x y z>`: other players and bosses walking;
    /// - `2f 37 <ent> 02 <x y z> <direction>`, `2e 37 <ent> <4 bytes> 00 01 <x y z>` (a run starting);
    /// - `1e 37 <ent> 14 <x y z>` or `<ent> 11 02 <x y z>`; `3c 37 <ent> 03 <x y z>` a teleport (the boss's to the arena's edges);
    /// - `2a 38` the caster's place; `02 38` with the 02 flag the target's, read only on yourself and on a boss (checked: a
    ///   cast on the boss carries the boss's place, median 0 cm off its own records).
    fn parse_own_position(&self, packet: &[u8]) {
        let len = read_varint(packet, 0);
        if len.length <= 0 {
            return;
        }
        let op = len.length as usize;
        let Some(b) = packet.get(op + 2..) else { return };
        let local = self.data_storage.local_player_id();
        let me = |id: i32| Some(id as i64) == local;
        let f = |at: usize| b.get(at..at + 4).map(|x| f32::from_le_bytes([x[0], x[1], x[2], x[3]]));
        let local_id = local.map(|l| l as i32);
        let (who, at, jump) = match packet.get(op..op + 2) {
            Some([0x23, 0x36]) if b.first() == Some(&0) => (local_id, 6, true),
            Some([0x21, 0x36]) => {
                // Only a whole zone frame (its x y z end at body +28): an 11-byte `21 36` read maps like 2673994094.
                if let Some(m) = b.get(4..8).filter(|_| b.len() >= 28) {
                    self.data_storage.set_player_map(u32::from_le_bytes([m[0], m[1], m[2], m[3]]));
                }
                (local_id, 16, true)
            }
            // A movement record `<ent> <kind bytes> <x y z>`: x's offset after the entity, when the kind bytes match.
            Some(&[o @ (0x1a | 0x1b | 0x1c | 0x1e | 0x2e | 0x2f | 0x3c), 0x37]) => {
                let e = read_varint(b, 0);
                if e.length <= 0 {
                    return;
                }
                let l = e.length as usize;
                let at = match (o, b.get(l..).unwrap_or_default()) {
                    (0x3c, [3, ..]) | (0x2f, [2, ..]) | (0x1e, [0x14, ..]) => 1,
                    (0x1a, [0, 0, ..]) | (0x1b | 0x1c, [5, 3, ..]) | (0x1e, [0x11, 2, ..]) => 2,
                    (0x2e, [_, _, _, _, 0, 1, ..]) => 6,
                    _ => return,
                };
                (Some(e.value), l + at, o == 0x3c)
            }
            Some([0x2a, 0x38]) => {
                // Each varint is checked before the next offset is built on it: a cut record reads length -1.
                let target = read_varint(b, 0);
                if target.length <= 0 {
                    return;
                }
                let seq = read_varint(b, target.length as usize + 2);
                if seq.length <= 0 {
                    return;
                }
                let caster = read_varint(b, target.length as usize + 2 + seq.length as usize + 20);
                let end = target.length as usize + 2 + seq.length as usize + 20 + caster.length.max(0) as usize;
                if caster.length <= 0 || end + 12 > b.len() {
                    return;
                }
                (Some(caster.value), b.len() - 12, false)
            }
            Some([0x02, 0x38]) => {
                let caster = read_varint(b, 0);
                let o = caster.length as usize;
                if caster.length <= 0 || b.get(o) != Some(&0) {
                    return;
                }
                let target = read_varint(b, o + 7);
                if target.length <= 0 {
                    return;
                }
                let at = o + 7 + target.length as usize;
                if me(caster.value)
                    && let Some(h) = f(at).filter(|h| h.abs() <= 360.0)
                {
                    self.data_storage.set_player_heading(h);
                }
                // The place after the 02 flag is the target's: the caster's only on a cast on itself (on Ludra, 782 of
                // your 923 casts target the boss, which put you in the arena's middle).
                if b.get(o + 6) != Some(&2) || (target.value != caster.value && !self.data_storage.is_boss(target.value)) {
                    return;
                }
                (Some(target.value), at + 4, false)
            }
            _ => return,
        };
        if let (Some(x), Some(y), Some(z)) = (f(at), f(at + 4), f(at + 8)) {
            // The dash's direction ×100 is no place: nobody stands within 1 m of the map's origin.
            if [x, y, z].iter().all(|v| v.is_finite() && v.abs() < 1e6) && x.hypot(y).hypot(z) > 101.0 {
                // No id yet: a zone load's teleport, always yours.
                if who.is_none_or(me) {
                    self.data_storage.set_player_position([x, y, z]);
                }
                if let Some(w) = who {
                    self.data_storage.note_track(w, x, y, self.packet_time(), jump);
                }
            }
        }
    }

    // ===== BOSS SCENE (09 38 / 02 38 / 48 38 / 41 36 / 42 36) =====

    /// What the boss does on the ground, for the replay and the mechanic alerts (layouts in combat::boss_scene): the
    /// casts it and its objects announce, its facing, the ground markers, the mechanic objects, the Colours teams, and
    /// the pull's start (a player's first cast on it, the enrage clock).
    fn parse_boss_scene(&self, packet: &[u8]) {
        use crate::combat::boss_scene::{is_debuff, is_mechanic_object, is_start, team_of};
        let len = read_varint(packet, 0);
        if len.length <= 0 {
            return;
        }
        let op = len.length as usize;
        let Some(b) = packet.get(op + 2..) else { return };
        let e = read_varint(b, 0);
        if e.length <= 0 {
            return;
        }
        let (id, l) = (e.value, e.length as usize);
        let f = |at: usize| b.get(at..at + 4).map(|x| f32::from_le_bytes([x[0], x[1], x[2], x[3]]));
        let u32_at = |at: usize| b.get(at..at + 4).map(|x| i32::from_le_bytes([x[0], x[1], x[2], x[3]]));
        let t = self.packet_time();
        let ds = &self.data_storage;
        match packet.get(op..op + 2) {
            // <caster> <flag> <skill> 01 02 <target> <heading> <x y z> <cast ms varint>
            Some([0x09, 0x38]) => {
                let (Some(skill), Some([1, 2])) = (u32_at(l + 1), b.get(l + 5..l + 7)) else { return };
                let target = read_varint(b, l + 7);
                if target.length <= 0 {
                    return;
                }
                let at = l + 7 + target.length as usize;
                let cast = read_varint(b, at + 16);
                let (Some(heading), Some(x), Some(y)) = (f(at), f(at + 4), f(at + 8)) else { return };
                if cast.length <= 0 || self.is_player_id(id) || ds.is_summon(id) {
                    return;
                }
                let boss = ds.is_boss(id);
                ds.with_scene(|s, code| {
                    if boss {
                        s.note_heading(id, t, heading);
                    }
                    s.note_cast(t, id, code(id), skill, cast.value, target.value, x, y);
                });
            }
            // <caster> 00 <skill> <seq> <flag> <target> <heading>
            Some([0x02, 0x38]) => {
                let target = read_varint(b, l + 7);
                let Some(skill) = u32_at(l + 1).filter(|_| b.get(l) == Some(&0) && target.length > 0) else { return };
                let heading = f(l + 7 + target.length as usize);
                if ds.is_boss(id) {
                    let team = team_of(skill);
                    ds.with_scene(|s, _| match (team, heading) {
                        (Some(team), _) => s.note_team(t, target.value, team),
                        (None, Some(h)) => {
                            s.note_heading(id, t, h);
                            // A skill with no announce (Rahu's double cleave, the chain's last parts): its execution is its cast.
                            if is_start(skill) {
                                s.note_cast(t, id, None, skill, 0, target.value, f32::NAN, f32::NAN);
                            }
                        }
                        _ => {}
                    });
                } else if ds.is_boss(target.value) && self.is_player_id(id) {
                    ds.with_scene(|s, code| s.note_pull(target.value, code(target.value), t));
                }
            }
            // <caster> 00 00 <skill>: a cast called off (only a cast of that skill under way by that caster is dropped).
            Some([0x0c, 0x38]) => {
                let Some(skill) = u32_at(l + 2).filter(|_| !self.is_player_id(id)) else { return };
                ds.with_scene(|s, code| s.note_cancel(t, id, code(id), skill));
            }
            // <caster> <skill> <seq> 02 <5 bytes> <x y z> <heading> <ms to the hit u16>
            Some([0x48, 0x38]) => {
                let (Some(skill), Some(x), Some(y), Some(d)) = (u32_at(l), f(l + 11), f(l + 15), b.get(l + 27..l + 29)) else { return };
                if [x, y].iter().all(|v| v.is_finite() && v.abs() < 1e6) {
                    ds.with_scene(|s, _| s.note_mark(t, skill, x, y, u16::from_le_bytes([d[0], d[1]]) as i32));
                }
            }
            // <ent> <mask u32 (u16 before 12-16)> <gate> [<name len> <name>] <code u32> 00 02 <x y z> <heading>
            // The mask's low byte is the kind: 0x14 / 0x1C / 0x1F, 0x04 for a floor grid's tiles. Gate bit 0: a name
            // follows (Rahu's bomb puddle 2920725 carries the name of who dropped it). The code tells a mechanic's object.
            Some([0x41, 0x36]) => {
                let code_at = |gate: usize| {
                    let named = b.get(gate)? & 1 == 1;
                    let at = if named { gate + 2 + *b.get(gate + 1)? as usize } else { gate + 1 };
                    let code = u32_at(at)?;
                    (is_mechanic_object(code) && b.get(at + 4..at + 6) == Some(&[0, 2])).then_some((code, at + 4))
                };
                let Some((code, at)) = code_at(l + 4).or_else(|| code_at(l + 2)) else { return };
                if let (Some(x), Some(y), Some(h)) = (f(at + 2), f(at + 6), f(at + 14))
                    && [x, y].iter().all(|v| v.is_finite() && v.abs() < 1e6)
                {
                    ds.with_scene(|s, _| s.note_object(id, t, code, x, y, h));
                }
            }
            Some([0x42, 0x36]) => ds.with_scene(|s, _| s.note_gone(id, t)),
            // <target> <2 bytes> <seq> <4 bytes> <ms i64> <expiry i64> <caster> 01 <skill u32>: an effect on the target.
            Some([0x2a, 0x38]) => {
                let seq = read_varint(b, l + 2);
                if seq.length <= 0 {
                    return;
                }
                let at = l + 2 + seq.length as usize + 4;
                let caster = read_varint(b, at + 16);
                if caster.length <= 0 {
                    return;
                }
                let (Some(ms), Some(skill)) = (b.get(at..at + 8), u32_at(at + 16 + caster.length as usize + 1)) else { return };
                let ms = i64::from_le_bytes(ms.try_into().unwrap());
                if is_debuff(skill) && (1..=600_000).contains(&ms) && self.is_player_id(id) {
                    ds.with_scene(|s, code| s.note_debuff(t, id, skill, ms as i32, caster.value, code(caster.value)));
                }
            }
            _ => {}
        }
    }

    // ===== HIDDEN CUBES (34 36 / 35 36) =====

    /// Hidden cubes showing up near the local player, for the cube guide: an env object spawn
    /// `34 36 <entity varint> <2 bytes> <env id u32> <x f32> <y f32> <z f32> ...` whose env id the client names "Hidden Cube",
    /// gone with `35 36 <entity varint> <kind> <reason>`. Reason 01 is an object out of your sight, not gone: the cube
    /// stays on the guide (a zone load or a later `35 36` with another reason drops it); see hidden_cubes_spawn_and_go.
    fn parse_hidden_cube(&self, packet: &[u8]) {
        let len = read_varint(packet, 0);
        if len.length <= 0 {
            return;
        }
        let op = len.length as usize;
        let Some(b) = packet.get(op + 2..) else { return };
        let spawn = match packet.get(op..op + 2) {
            Some([0x34, 0x36]) => true,
            Some([0x35, 0x36]) => false,
            _ => return,
        };
        let entity = read_varint(b, 0);
        if entity.length <= 0 {
            return;
        }
        if !spawn {
            // ponytail: a cube opened by someone else while out of your sight stays on the guide until the next zone load.
            if b.get(entity.length as usize + 1) != Some(&1) {
                self.data_storage.remove_cube(entity.value);
            }
            return;
        }
        let at = entity.length as usize + 2;
        let Some(f) = b.get(at..at + 16) else { return };
        let env = u32::from_le_bytes([f[0], f[1], f[2], f[3]]);
        let hidden = matches!(env, 1200036..=1200041 | 1200667 | 1200707 | 1201502..=1201505 | 1300081..=1300083 | 1300754 | 1301199 | 1301200 | 1301242..=1301245 | 1100056 | 1100094);
        let p = [4, 8, 12].map(|i| f32::from_le_bytes([f[i], f[i + 1], f[i + 2], f[i + 3]]));
        if hidden && p.iter().all(|v| v.is_finite() && v.abs() < 1e6) {
            self.data_storage.add_cube(entity.value, p);
        }
    }

    // ===== STAGGER (05 E0) =====

    /// Boss stagger gauge, always a standalone packet (never in a bundle):
    /// long  `<len> 05 E0 <id varint> 03 01 <u32 LE max> <u32 LE cur> <state>`
    ///       (state 03 = gauge shown, 02 = dropping, 00 = refilled after a break);
    /// short `<len> 05 E0 <id varint> 00 03 02` = gauge broken (groggy), sent twice.
    fn parse_stagger_packet(&self, packet: &[u8]) -> bool {
        let length_info = read_varint(packet, 0);
        if length_info.length <= 0 {
            return false;
        }
        let op = length_info.length as usize;
        if packet.len() < op + 3 || packet[op] != 0x05 || packet[op + 1] != 0xE0 {
            return false;
        }
        let id = read_varint(packet, op + 2);
        if id.length <= 0 || !(100..=9_999_999).contains(&id.value) {
            return false;
        }
        match &packet[op + 2 + id.length as usize..] {
            [0x03, 0x01, rest @ ..] if rest.len() >= 9 => {
                let max = parse_u32_le(rest, 0);
                let cur = parse_u32_le(rest, 4);
                if max == 0 || max > 1_000_000 || cur > max {
                    return false;
                }
                self.data_storage.set_stagger(id.value, cur as i32, max as i32);
                true
            }
            [0x00, _, ..] => {
                self.data_storage.break_stagger(id.value);
                true
            }
            _ => false,
        }
    }

    // ===== DEATH PACKET (41 36) =====

    fn parse_death_packet(&self, packet: &[u8]) {
        let length_info = read_varint(packet, 0);
        if length_info.length < 0 {
            return;
        }
        let offset = length_info.length as usize;
        if offset + 1 >= packet.len() {
            return;
        }
        // `04 8D <victim varint> <skill u32> <killer varint> ...`, a death and its killer (1016 of 1017 in the logs
        // with the victim's HP at 0). A player's death comes only as this: packets_20261124_022543, 02:26:29.883, the
        // local player 2902 at 0 HP, no `42 36`. Mobs keep the flag 3 below, which follows this record for them.
        if packet[offset] == 0x04 && packet[offset + 1] == 0x8D {
            let victim = read_varint(packet, offset + 2);
            if victim.length > 0 && self.is_player_id(victim.value) {
                self.data_storage.mark_entity_dead_at(victim.value, self.packet_time());
                // The killer after the skill code: a player you (or your summon) killed counts for the PvP popup.
                let at = offset + 2 + victim.length as usize + 4;
                let killer = read_varint(packet, at);
                if killer.length > 0 {
                    // Then two bytes and, for a player killer only, `<len u8> <name>` (and its legion): a mob has 0
                    // there (packets_20261126_204704: 1605 of 2498 named; packets_20261124_022543: the mob, 0).
                    let n = at + killer.length as usize + 2;
                    let len = packet.get(n).copied().unwrap_or(0) as usize;
                    let name = packet.get(n + 1..n + 1 + len).and_then(|b| std::str::from_utf8(b).ok()).filter(|s| !s.is_empty());
                    self.data_storage.note_player_kill(victim.value, killer.value, name);
                }
            }
            return;
        }
        // Death opcode. Pre-2026-06 it was 0x3641 ([0x41,0x36]); the June 2026
        // update shifted the 0x36 spawn/death family by +1, so it is now 0x3642
        // ([0x42,0x36]). Accept both — the flag==3 check below rejects anything
        // that isn't actually a combat death.
        if packet[offset + 1] != 0x36 || (packet[offset] != 0x41 && packet[offset] != 0x42) {
            return;
        }
        let mut pos = offset + 2;

        let entity_info = read_varint(packet, pos);
        if entity_info.length <= 0 {
            return;
        }
        let entity_id = entity_info.value;
        pos += entity_info.length as usize;

        // Skip VarInt (always 0)
        let skip_info = read_varint(packet, pos);
        if skip_info.length <= 0 {
            return;
        }
        pos += skip_info.length as usize;

        // Death flag: 1 = zone-init (entity loaded dead), 3 = combat death
        let flag_info = read_varint(packet, pos);
        if flag_info.length <= 0 {
            return;
        }

        if flag_info.value == 3 {
            tracing::trace!("Death event: entity {} killed in combat", entity_id);
            self.data_storage.mark_entity_dead_at(entity_id, self.packet_time());
        }
    }

    // ===== DOT PACKET =====

    fn parse_dot_packet(&mut self, packet: &[u8]) {
        let length_info = read_varint(packet, 0);
        if length_info.length < 0 {
            return;
        }
        let offset = length_info.length as usize;

        if packet.len() <= offset + 1 {
            return;
        }
        if packet[offset] != 0x05 || packet[offset + 1] != 0x38 {
            return;
        }
        let mut offset = offset + 2;
        let target_info = read_varint(packet, offset);
        if target_info.length < 0 {
            return;
        }
        offset += target_info.length as usize;

        if offset >= packet.len() {
            return;
        }
        let effect_type = packet[offset] as u32;
        offset += 1;
        // Effect type: 0x02/0x0A = damage; 0x01/0x09 = heal; 0x0B = HoT.
        // 0x00 = status, 0x08 = buff. Exact match, NOT bitmask — 0x0B (HoT) has bit
        // 1 set and would leak through a mask.
        let is_damage = effect_type == 0x02 || effect_type == 0x0A;
        let is_heal = effect_type == 0x01 || effect_type == 0x09 || effect_type == 0x0B;
        if !is_damage && !is_heal {
            return;
        }

        let actor_info = read_varint(packet, offset);
        // Damage-on-self is rejected as noise; a self-HEAL is legitimate healing.
        if actor_info.length < 0 || (is_damage && actor_info.value == target_info.value) {
            tracing::debug!("DOT: bad actor or self-damage");
            return;
        }
        offset += actor_info.length as usize;

        let unknown_info = read_varint(packet, offset);
        if unknown_info.length < 0 {
            return;
        }
        offset += unknown_info.length as usize;

        if offset + 4 > packet.len() {
            return;
        }
        let skill_code = parse_u32_le(packet, offset) as i32 / 100;
        offset += 4;

        if !is_valid_skill_code(skill_code) {
            return;
        }

        let amount_info = read_varint(packet, offset);
        if amount_info.length < 0 || amount_info.value <= 0 || amount_info.value > 99_999_999 {
            return;
        }

        if is_heal {
            // Healing done — recorded per healer. No allowlist (the heal effect_type
            // is the gate). HoT = 0x0B. This runs on framed perfect packets only, so
            // there is no embedded over-read into adjacent records (the artifact that
            // produced bogus multi-million single-tick "heals" in offline scans).
            self.data_storage.append_heal(
                actor_info.value,
                target_info.value,
                skill_code,
                amount_info.value as i64,
                effect_type == 0x0B,
            );
            return;
        }

        // Damage DoT: gated by the curated dot-skill allowlist.
        if !self.dot_damage_skill_ids.contains(&skill_code) {
            tracing::trace!("DOT: skill {} not in dot_ids (set size={})", skill_code, self.dot_damage_skill_ids.len());
            return;
        }

        let mut pdp = ParsedDamagePacket::new();
        if let Some(ts) = self.override_timestamp {
            pdp.set_timestamp(ts);
        }
        pdp.set_dot(true);
        pdp.set_target_id(target_info.value);
        pdp.set_actor_id(actor_info.value);
        pdp.set_skill_code(skill_code);
        pdp.set_damage(amount_info.value);

        if pdp.actor_id() != pdp.target_id() {
            self.data_storage.append_damage(pdp);
        }
    }

    // ===== HP/MP UPDATE =====

    fn parse_hp_mp_update_packet(&self, packet: &[u8]) -> bool {
        let length_info = read_varint(packet, 0);
        if length_info.length < 0 {
            return false;
        }
        let offset = length_info.length as usize;
        if offset + 1 >= packet.len() {
            return false;
        }
        if packet[offset] != 0x1B || packet[offset + 1] != 0x92 {
            return false;
        }

        let mut pos = offset + 2;
        let actor_info = read_varint(packet, pos);
        if actor_info.length <= 0 || actor_info.value < 100 || actor_info.value > 9_999_999 {
            return false;
        }
        let actor_id = actor_info.value;
        pos += actor_info.length as usize;

        let hp_info = read_varint(packet, pos);
        if hp_info.length <= 0 {
            return false;
        }
        pos += hp_info.length as usize;

        let hp_max_info = read_varint(packet, pos);
        if hp_max_info.length <= 0 || hp_max_info.value <= 0 || hp_max_info.value > 50_000_000 {
            return false;
        }

        // Always store HP — the entity may not be in mob_data yet if spawn
        // packet arrived before the capture started
        self.data_storage.append_mob_hp(actor_id, hp_max_info.value);

        true
    }

    // ===== SUMMON OWNERSHIP (04 8D) =====

    fn parse_summon_ownership_packet(&self, packet: &[u8]) -> bool {
        let length_info = read_varint(packet, 0);
        if length_info.length < 0 {
            return false;
        }
        let offset = length_info.length as usize;
        if offset + 1 >= packet.len() {
            return false;
        }
        if packet[offset] != 0x04 || packet[offset + 1] != 0x8D {
            return false;
        }

        let mut pos = offset + 2;
        let summon_info = read_varint(packet, pos);
        if summon_info.length <= 0 || summon_info.value < 100 {
            return false;
        }
        let summon_id = summon_info.value;
        pos += summon_info.length as usize;

        // Skip 4-byte fixed field
        if pos + 4 > packet.len() {
            return false;
        }
        pos += 4;

        let owner_info = read_varint(packet, pos);
        if owner_info.length <= 0 || owner_info.value < 100 {
            return false;
        }
        let owner_id = owner_info.value;
        pos += owner_info.length as usize;

        if owner_id == summon_id {
            return false;
        }

        // Only link confirmed summons
        if self.data_storage.is_confirmed_summon(summon_id) {
            self.data_storage.append_summon(owner_id, summon_id);
        }

        // Name field after owner ID
        let meta_info = read_varint(packet, pos);
        if meta_info.length > 0 {
            pos += meta_info.length as usize;
            if pos < packet.len() {
                let name_len = packet[pos] as usize;
                if (1..=36).contains(&name_len) && pos + 1 + name_len <= packet.len() {
                    self.register_utf8_nickname(packet, owner_id, pos + 1, name_len);
                }
            }
        }

        true
    }

    // ===== EMBEDDED 04 8D SCAN =====

    // ===== LIVE ENTITY HP (8D <id> 02 01 00 <u32 LE current HP>) =====

    /// Live current-HP feed. Combat packets embed, per affected entity, a record
    /// `8D <entityId varint> <disc 3 bytes> <u32 LE current HP> 00 00 00 00`, where
    /// `disc` is `02 01 00` for NPCs/mobs and `01 01 01` for the local player. We
    /// capture the NPC readings so the boss bar can show REAL current HP — it
    /// declines as the boss is hit and jumps back up on a heal/phase reset (a
    /// Training Scarecrow floors at 1 then resets to full). Max HP is not in this
    /// record; it comes from the spawn packet or the observed peak (see
    /// `set_mob_current_hp`). The `02` discriminator keeps the player's own
    /// `01 01 01` record out of the mob HP store.
    fn is_player_id(&self, id: i32) -> bool {
        self.data_storage.local_player_id() == Some(id as i64) || self.data_storage.is_known_player(id)
    }

    fn scan_for_entity_hp(&self, data: &[u8]) {
        let mut i = 0;
        while i + 1 < data.len() {
            if data[i] != 0x8D {
                i += 1;
                continue;
            }
            let id_info = read_varint(data, i + 1);
            if id_info.length <= 0 || !(100..=9_999_999).contains(&id_info.value) {
                i += 1;
                continue;
            }
            let disc = i + 1 + id_info.length as usize;
            // Full record: `02 01 00 <u32 LE current HP> 00 00 00 00`. The 4 trailing
            // bytes (a second u32, always zero in this feed) are REQUIRED — without
            // them a look-alike sub-record `8D <id> 02 01 00 <other u32> <terminator>`
            // gets misread as a huge HP value and inflates the max (denominator),
            // which makes the boss-bar percentage read far too low.
            if disc + 11 > data.len() {
                i += 1;
                continue;
            }
            if data[disc] == 0x02
                && data[disc + 1] == 0x01
                && data[disc + 2] == 0x00
                && data[disc + 7] == 0x00
                && data[disc + 8] == 0x00
                && data[disc + 9] == 0x00
                && data[disc + 10] == 0x00
            {
                let h = disc + 3;
                let cur = u32::from_le_bytes([data[h], data[h + 1], data[h + 2], data[h + 3]]);
                // Sanity bound against misparses: the max HP the spawn gave, else 100 M
                // (Ludra has 194.5 M). Players also send `02 01 00` records, so known
                // player ids (and the local player) are kept out of the mob HP store.
                let cap = self.data_storage.get_mob_hp(id_info.value).map_or(100_000_000, |m| m.max(100_000_000) as u32);
                if cur <= cap && !self.is_player_id(id_info.value) {
                    self.data_storage.set_mob_current_hp_at(id_info.value, cur as i32, self.packet_time());
                }
                i = disc + 11;
                continue;
            }
            i += 1;
        }
    }

    fn scan_for_embedded_04_8d(&self, data: &[u8]) -> bool {
        let mut found_any = false;
        let mut search_offset = 0;
        let pattern: [u8; 2] = [0x04, 0x8D];

        while search_offset + 1 < data.len() {
            let idx = find_pattern(data, search_offset, &pattern);
            if idx.is_none() {
                break;
            }
            let idx = idx.unwrap();

            search_offset = idx + 2;
            if search_offset >= data.len() {
                break;
            }

            let summon_info = read_varint(data, search_offset);
            if summon_info.length <= 0 || !(100..=9_999_999).contains(&summon_info.value) {
                continue;
            }
            let summon_id = summon_info.value;

            let fixed_field_start = search_offset + summon_info.length as usize;
            if fixed_field_start + 4 > data.len() {
                continue;
            }

            // Scan for E0/E2 07 anchor
            let after_fixed = fixed_field_start + 4;
            let scan_end = std::cmp::min(data.len() - 1, after_fixed + 128);
            let mut anchor_idx = None;
            for i in after_fixed..scan_end {
                if (data[i] == 0xE0 || data[i] == 0xE2) && data[i + 1] == 0x07 {
                    anchor_idx = Some(i);
                    break;
                }
            }

            let anchor_idx = match anchor_idx {
                Some(i) => i,
                None => continue,
            };

            // Read owner ID backward from anchor
            let mut owner_id: i32 = -1;
            for v_len in 1..=3usize {
                if anchor_idx < v_len {
                    continue;
                }
                let v_start = anchor_idx - v_len;
                if v_start < after_fixed && v_start > 0 {
                    // skip if out of range but allow 0
                }
                if !can_read_varint(data, v_start) {
                    continue;
                }
                let v = read_varint(data, v_start);
                if v.length == v_len as i32 && (100..=99_999).contains(&v.value) {
                    owner_id = v.value;
                    break;
                }
            }
            if owner_id == -1 || owner_id == summon_id {
                continue;
            }

            // Read owner name
            let name_len_idx = anchor_idx + 2;
            if name_len_idx >= data.len() {
                continue;
            }
            let name_len = data[name_len_idx] as usize;
            if !(2..=36).contains(&name_len) || name_len_idx + 1 + name_len > data.len() {
                continue;
            }
            let name_bytes = &data[name_len_idx + 1..name_len_idx + 1 + name_len];
            let name = match std::str::from_utf8(name_bytes) {
                Ok(s) => s,
                Err(_) => continue,
            };
            let sanitized = match sanitize_nickname(name) {
                Some(s) => s,
                None => continue,
            };
            if sanitized.len() < 2 {
                continue;
            }

            if self.data_storage.is_confirmed_summon(summon_id) {
                self.data_storage.append_summon(owner_id, summon_id);
            }
            self.data_storage.append_nickname(owner_id, &sanitized);
            found_any = true;

            search_offset = name_len_idx + 1 + name_len;
        }

        found_any
    }

    // ===== EMBEDDED 40 36 SCAN =====

    fn scan_for_embedded_40_36(&mut self, data: &[u8]) {
        let mut i = 0;
        while i + 5 < data.len() {
            // Spawn family shifted +1 in June 2026: mob/summon 0x40->0x41,
            // player 0x44->0x45. Accept both old and new leading bytes.
            if data[i + 1] == 0x36 && matches!(data[i], 0x40 | 0x41 | 0x44 | 0x45) {
                if i > 0 && data[i - 1] == 0x00 {
                    i += 2;
                    continue;
                }
                let target_info = read_varint(data, i + 2);
                if target_info.length > 0 && (100..=9_999_999).contains(&target_info.value) {
                    if data[i] == 0x44 || data[i] == 0x45 {
                        // 44/45 36 = player spawn — extract name
                        self.parse_player_spawn_name(data, i + 2);
                    } else {
                        // 40/41 36 = summon/mob spawn
                        let mut real_id = target_info.value;
                        if real_id > 1_000_000 {
                            real_id = (real_id & 0x3FFF) | 0x4000;
                        }
                        if !self.data_storage.is_mob(real_id) {
                            self.parse_summon_spawn_at(data, i + 2);
                        }
                    }
                }
                i += 2 + target_info.length.max(0) as usize;
            } else {
                i += 1;
            }
        }
    }

    /// Bind the local player from the account character-select list.
    ///
    /// At login (and after a relog) the game broadcasts the account's character
    /// list as a run of entries `03 <entity_id u32 LE> <name_len u8> <utf8 name>`,
    /// one per character on the account — including alts that are not in the world.
    /// When you are already loaded into a zone there is no in-world `45 36` spawn
    /// for the character you are playing, so this list is the only place the local
    /// player's name↔id pairing appears (verified against two live captures where
    /// the self id, e.g. 4715/6289 across a relog, only surfaced here).
    ///
    /// We bind ONLY the entry whose name matches the user-configured character
    /// name — that drives the existing local-player auto-bind. Alts are
    /// deliberately skipped so we never create a phantom entity that never
    /// fights. The entity id is u32 little-endian here, unlike the varint used by
    /// the `36`-family spawn opcodes. The entry has no reliable leading tag (a
    /// `03` seen in one class's list was coincidental), so we scan for the
    /// `<id u32-LE> <name_len> <name>` shape directly and let the exact
    /// character-name match reject false positives.
    fn scan_char_list_self(&self, data: &[u8]) {
        let local_name = match self.data_storage.local_character_name() {
            Some(n) => n.trim().to_string(),
            None => return,
        };
        if local_name.is_empty() {
            return;
        }
        let mut i = 0;
        while i + 5 < data.len() {
            let entity_id =
                u32::from_le_bytes([data[i], data[i + 1], data[i + 2], data[i + 3]]);
            if !(100..=9_999_999).contains(&entity_id) {
                i += 1;
                continue;
            }
            let name_len = data[i + 4] as usize;
            if !(2..=36).contains(&name_len) {
                i += 1;
                continue;
            }
            let name_start = i + 5;
            let name_end = name_start + name_len;
            if name_end > data.len() {
                i += 1;
                continue;
            }
            if let Ok(name) = std::str::from_utf8(&data[name_start..name_end]) {
                if let Some(sanitized) = sanitize_nickname(name) {
                    if sanitized.trim() == local_name {
                        self.data_storage.append_nickname_authoritative(entity_id as i32, &sanitized);
                        tracing::info!(
                            "char-list: bound local player '{}' -> entity {}",
                            sanitized,
                            entity_id
                        );
                        return;
                    }
                }
            }
            i += 1;
        }
    }

    /// Bind entity ids to character names from the game's masked identity records.
    ///
    /// The self record (`33 36`) and the other-player record (`45 36`) share one
    /// layout:
    ///
    /// ```text
    /// <opcode 2B> <entity_id varint> <mask1 u32 LE> <mask2 u8> [mask2 & 0x01] <len u8><utf8 name>
    /// ```
    ///
    /// The name is present exactly when bit 0 of `mask2` is set; the remaining
    /// bits of `mask2` vary with whatever else the record carries. Earlier
    /// versions of this parser keyed off the literal bytes that happened to sit
    /// in that position — `0B 37` for the self record, a bare `07` for player
    /// spawns — but those are just two observed `mask2` values. A patch that set
    /// any other bit silently stopped resolving names: in the reference capture
    /// the self record carries `mask2 = 0x37` and player records `0x07`, so the
    /// `0B 37` matcher found nothing and every party member stayed as `#id`.
    /// Reading the mask bit is version-stable across that kind of change.
    ///
    /// Other players' records sit mid-packet too, so this scans every byte. The parse
    /// itself is `masked_identity_at`.
    fn scan_masked_identity(&self, data: &[u8]) {
        let mut i = 0;
        while i + 8 < data.len() {
            // 0x45/0x44 = another player (pre/post the June 2026 shift). The self record (0x33) is not
            // looked for here: see parse_self_record.
            if data[i + 1] != 0x36 || (data[i] != 0x45 && data[i] != 0x44) {
                i += 1;
                continue;
            }
            match masked_identity_at(data, i) {
                Some((id, name, end)) => {
                    self.data_storage.note_low_id_entity(id);
                    self.data_storage.append_nickname_authoritative(id, &name);
                    tracing::debug!("player record: '{}' -> entity {}", name, id);
                    i = end;
                }
                None => i += 1,
            }
        }
    }

    /// `33 36`, the record of the character *you* are playing, read only from the front of a whole packet
    /// (always its own packet: every login and switch in the packet logs, 10/11 to 10/19). The byte scan that used to
    /// find it anywhere also matched a `33 36` inside another packet, and an unknown player ("TopBanana") became you.
    /// Your side in a battlefield, which never comes as a party roster (`02 97`): `00 92` your group, `xx 96` the
    /// rest of the force, `22 92` one group member (packets_20261124_192028, 19:24:17, 10 names, exactly the players
    /// healed and helped in the fight). Each member is `24 <36-char id> <u32> <u16> <server u16> <len u8> <name>`, e.g.
    /// `24 "C96633AA-199D-4A75-A908-384BBBDEEC32" f5b50300 0000 fd08 06 "fatboy"`. A `00 92` naming one player alone
    /// (queueing, leaving) is no group.
    /// An Abyss force is the same (packets_20261126_204704): `02 96` the whole force in groups of up to five (on
    /// joining one, 20:57:42), `1e 96` / `1d 96` some of its groups, `0a 96` one member joining, and
    /// `22 96 <member key 8B> <group key 8B> <state>` one leaving (Banana at 20:51:19, gone from the next roster).
    fn parse_battle_team(&self, packet: &[u8]) {
        let len = read_varint(packet, 0);
        if len.length <= 0 {
            return;
        }
        let at = len.length as usize;
        let Some(&[op0, op1]) = packet.get(at..at + 2) else { return };
        if !(op1 == 0x96 || (op1 == 0x92 && matches!(op0, 0x00 | 0x22))) {
            return;
        }
        // `2E 96 <force key 8B> <why>`: you are out of the force or battlefield (08 the match ended, 03 the force
        // was disbanded). Only on the way out in every capture (11/24, 11/26, 12/13); the side goes with it.
        if (op0, op1) == (0x2E, 0x96) && packet.len() == at + 2 + 9 {
            self.data_storage.set_battle_team(Vec::new(), false, true);
            return;
        }
        if (op0, op1) == (0x22, 0x96) && packet.len() == at + 2 + 17 {
            if let Ok(key) = packet[at + 2..at + 10].try_into() {
                self.data_storage.remove_battle_member(&key);
            }
            return;
        }
        let is_member_id = |b: &[u8]| {
            b.iter().enumerate().all(|(k, &c)| if matches!(k, 8 | 13 | 18 | 23) { c == b'-' } else { c.is_ascii_hexdigit() })
        };
        let mut names = Vec::new();
        let mut i = at + 2;
        while i + 46 < packet.len() {
            if packet[i] != 0x24 || !is_member_id(&packet[i + 1..i + 37]) {
                i += 1;
                continue;
            }
            let n = i + 37 + 8;
            let name_len = packet[n] as usize;
            if let Some(Ok(name)) = packet.get(n + 1..n + 1 + name_len).map(std::str::from_utf8) {
                if (1..=24).contains(&name_len) {
                    let mut key = [0u8; 8];
                    key.copy_from_slice(&packet[i + 37..n]);
                    names.push((key, name.to_string()));
                }
            }
            i = n + 1;
        }
        if !names.is_empty() {
            let alone = (op0, op1) == (0x00, 0x92) && names.len() == 1;
            self.data_storage.set_battle_team(names, (op0, op1) == (0x02, 0x96), alone);
        }
    }

    fn parse_self_record(&self, packet: &[u8]) {
        let len = read_varint(packet, 0);
        if len.length <= 0 {
            return;
        }
        let at = len.length as usize;
        if packet.get(at..at + 2) != Some(&[0x33, 0x36]) {
            return;
        }
        let Some((id, name, _)) = masked_identity_at(packet, at) else { return };
        // The same id again is a teleport within the zone; a new one, a new zone where every id was reissued.
        if self.data_storage.local_player_id().is_some_and(|l| l != id as i64) {
            self.data_storage.forget_old_zone();
        }
        self.data_storage.note_low_id_entity(id);
        self.data_storage.append_nickname_authoritative(id, &name);
        self.data_storage.set_local_player_id(Some(id as i64));
        // The game says who you are playing: adopt that name over whatever was typed or picked in the
        // dashboard (an alt, a stale name), so every "is this me?" check downstream lines up.
        if self.data_storage.local_character_name().as_deref().map(str::trim) != Some(name.as_str()) {
            self.data_storage.set_local_character_name(Some(name.clone()));
        }
        super::equip_parser::set_owner(&name);
        super::counters::set_owner(&name);
        tracing::info!("self record: local player '{}' -> entity {}", name, id);
    }

    // ===== PARTY ROSTER (02 97) =====

    /// Read the party roster the server broadcasts on any party change.
    ///
    /// ```text
    /// 02 97
    /// party_key    u32
    /// party_name   str            (u8 len + utf8)
    /// party_size   u8             party max size
    /// dungeon_id   u32
    /// unnamed      u8, u8
    /// leader_dbid  u64
    /// unnamed      u8, u8, u8
    /// member_count varint
    /// member × member_count:
    ///   presence_mask u8
    ///   slot          u8          1-based party slot
    ///   dbid          u64         account-level id; high u16 is the world id
    ///   nickname      str
    ///   unnamed       u32
    ///   level         u32
    ///   gear_score    u32         equip item level
    ///   server        u16, u16
    ///   unnamed       u8
    ///   combat_power  u64
    ///   unnamed       u16, u8
    /// ```
    ///
    /// This is the only packet that states who is in your party outright, so it
    /// is the authoritative roster — and it is where combat power comes from.
    /// It joins to in-world entities by NAME: `dbid` is an account id, unrelated
    /// to the session-scoped entity ids everything else uses.
    ///
    /// Empty slots are encoded with a zero mask and an empty name; parsing stops
    /// there because their short form would desync the walk.
    fn scan_party_roster(&self, data: &[u8]) {
        if data.len() < 32 {
            return;
        }
        let mut i = 0;
        while i + 24 < data.len() {
            if data[i] != 0x02 || data[i + 1] != 0x97 {
                i += 1;
                continue;
            }
            match parse_party_roster_at(data, i + 2) {
                Some((members, complete)) => {
                    tracing::debug!(
                        "Party roster: {} members (complete={})",
                        members.len(),
                        complete
                    );
                    // Your own entry: the game's item level and combat power for the character being played.
                    let me = self.data_storage.local_character_name();
                    if let Some((_, m)) = members.iter().find(|(name, _)| Some(name.trim()) == me.as_deref().map(str::trim)) {
                        super::equip_parser::set_power(m.gear_score, m.combat_power);
                    }
                    self.data_storage.set_party_roster(members, complete);
                    i += 2;
                }
                None => i += 1,
            }
        }
    }

    /// Extract the player name from a `44/45 36` player spawn sub-packet.
    ///
    /// Uses the same mask-gated layout as `scan_masked_identity`
    /// (`<id varint> <mask1 u32> <mask2 u8> [mask2 & 0x01] <len><utf8>`) rather
    /// than hunting for the literal `0x07` that older builds happened to put in
    /// the `mask2` slot.
    fn parse_player_spawn_name(&self, data: &[u8], offset_after_opcode: usize) {
        let actor_info = read_varint(data, offset_after_opcode);
        // Raid/invasion player ids run well past 99,999, so accept the full entity-id
        // range (matching the embedded-scan gate) or those spawns are silently dropped.
        if actor_info.length <= 0 || !(1..=9_999_999).contains(&actor_info.value) {
            return;
        }
        let actor_id = actor_info.value;
        let mask2_idx = offset_after_opcode + actor_info.length as usize + 4;
        if mask2_idx + 1 >= data.len() || data[mask2_idx] & 0x01 == 0 {
            return;
        }
        let name_len = data[mask2_idx + 1] as usize;
        if !(2..=36).contains(&name_len) || mask2_idx + 2 + name_len > data.len() {
            return;
        }
        let Ok(raw) = std::str::from_utf8(&data[mask2_idx + 2..mask2_idx + 2 + name_len]) else {
            return;
        };
        let Some(sanitized) = sanitize_nickname(raw) else {
            return;
        };
        if sanitized.len() != name_len {
            return;
        }
        // 45/44 36 player spawn is an authoritative id↔name source.
        self.data_storage.note_low_id_entity(actor_id);
        self.data_storage
            .append_nickname_authoritative(actor_id, &sanitized);
    }

    // ===== SUMMON PACKET (40 36) =====

    fn parse_summon_packet(&mut self, packet: &[u8]) -> bool {
        let length_info = read_varint(packet, 0);
        if length_info.length < 0 {
            return false;
        }
        let offset = length_info.length as usize;
        if offset + 1 >= packet.len() {
            return false;
        }
        if packet[offset + 1] != 0x36 {
            return false;
        }
        // Player spawn: 0x3644 pre-2026-06, 0x3645 after the June 2026 +1 shift.
        if packet[offset] == 0x44 || packet[offset] == 0x45 {
            self.parse_player_spawn_name(packet, offset + 2);
            return false;
        }
        // Mob/summon spawn: 0x3640 pre-2026-06, 0x3641 after the shift.
        if packet[offset] != 0x40 && packet[offset] != 0x41 {
            return false;
        }
        self.parse_summon_spawn_at(packet, offset + 2)
    }

    /// Parse a `41 36` spawn record (NPCs, summons/pets and transient
    /// skill-effect entities — never a real player, who gets a `45 36`/`33 36`
    /// record instead).
    ///
    /// ```text
    /// 41 36 <entity_id varint> <mask u32 LE> <subtree…> ×3 … [mask & 0x0010] <parent_key u32 LE>
    /// ```
    ///
    /// The low byte of `mask` doubles as the entity kind: `0x0C`/`0x0D` = NPC,
    /// `0x5F` = summon/pet, `0x1C` = a short-lived skill-effect entity parented
    /// to the skill's *target*. The first subtree opens with its own `mask2` byte
    /// whose bit 0 signals an inline name string (for a summon that name is the
    /// owner's), followed by the `u32` model / NPC-type id.
    ///
    /// `mask & 0x0010` declares a `parent_key`, and for a summon that is its
    /// owner's entity id — the one link that works even when nobody has been
    /// named yet. It sits past three variable-length subtrees, so instead of
    /// walking those we anchor on the owner block that directly follows it (see
    /// `find_spawn_parent_key`).
    fn parse_summon_spawn_at(&mut self, packet: &[u8], offset_after_opcode: usize) -> bool {
        let mut offset = offset_after_opcode;
        let target_info = read_varint(packet, offset);
        if target_info.length < 0 {
            return false;
        }
        offset += target_info.length as usize;

        let mut real_actor_id = target_info.value;
        if real_actor_id > 1_000_000 {
            real_actor_id = (real_actor_id & 0x3FFF) | 0x4000;
        }

        // This entity spawned via a mob/summon spawn (40/41 36), never a player
        // spawn. Record it so a summon / spell-effect that deals class-band damage
        // isn't mistaken for a player and can be attributed to its owner.
        self.data_storage.note_summon_spawn(real_actor_id);
        self.data_storage.note_low_id_entity(real_actor_id);

        if offset + 2 >= packet.len() {
            self.extract_and_register_mob_type(packet, offset, real_actor_id);
            return false;
        }
        // Read the mask as a u32 regardless of which width the server sent. The
        // two fields we test live in the low half either way — `kind` is the low
        // byte and `parent_key` is gated by bit 4 — so a wide read is correct for
        // both formats and only picks up bytes we never look at.
        let mask = u32::from_le_bytes([
            packet[offset],
            packet[offset + 1],
            *packet.get(offset + 2).unwrap_or(&0),
            *packet.get(offset + 3).unwrap_or(&0),
        ]);
        let kind = packet[offset];
        // An NPC on this id is a new entity: an owner link still kept for it belonged to the summon that had the id
        // before (packets_20261024_122715: the last boss, 37850, read as a stranger's pet and its fight as PvP).
        if matches!(kind, 0x0C | 0x0D) {
            self.data_storage.drop_summon_link(real_actor_id);
        }

        // The mask width changed from u16 to u32, which moves the subtree byte
        // that gates the inline name. Nothing else in this record is sensitive to
        // it: `find_spawn_parent_key` scans forward rather than indexing, and the
        // mob-type scan anchors on `offset`. So rather than version-sniffing the
        // stream, try both positions and keep whichever actually yields a name.
        //
        // Getting this wrong is not cosmetic. For a summon the inline name is the
        // *owner's* character name, and it is the fallback that attributes a pet's
        // damage to its player when no parent_key is present. A silently
        // mispositioned gate shows up as summons drifting back into their own rows.
        const MASK_U16_SUBTREE: usize = 2;
        const MASK_U32_SUBTREE: usize = 4;

        let read_name_at = |sub_offset: usize| -> Option<(String, usize)> {
            let gate = *packet.get(offset + sub_offset)?;
            if gate & 0x01 == 0 {
                return None;
            }
            let cursor = offset + sub_offset + 1;
            let name_len = *packet.get(cursor)? as usize;
            if !(1..=36).contains(&name_len) || cursor + 1 + name_len > packet.len() {
                return None;
            }
            let raw = std::str::from_utf8(&packet[cursor + 1..cursor + 1 + name_len]).ok()?;
            let sanitized = sanitize_nickname(raw)?;
            // A shorter result means sanitising trimmed something, i.e. this is
            // not cleanly a name field. This check is what makes trying two
            // positions safe: a wrong guess almost never decodes cleanly.
            (sanitized.len() == name_len).then(|| (sanitized, cursor + 1 + name_len))
        };

        // Current format first, so a live stream never depends on the fallback.
        let (spawn_name, cursor) = match read_name_at(MASK_U32_SUBTREE)
            .or_else(|| read_name_at(MASK_U16_SUBTREE))
        {
            Some((name, next)) => (Some(name), next),
            None => (None, offset + MASK_U32_SUBTREE + 1),
        };

        // Mob type / boss flag / HP still come from the existing scan, which
        // anchors on the model field this cursor now sits on.
        self.extract_and_register_mob_type(packet, offset, real_actor_id);

        // A `0x1C` effect entity is parented to the skill's TARGET, not its
        // caster, so its parent_key must never be treated as an owner. Its name,
        // when present, IS the caster's — that is the usable link for those.
        let is_summon = kind == 0x5F;

        if is_summon
            && mask & 0x0010 != 0
            && let Some(owner_id) = self.find_spawn_parent_key(packet, cursor, real_actor_id)
        {
            self.data_storage.note_low_id_entity(owner_id);
            self.data_storage
                .register_confirmed_summon_by_id(real_actor_id, owner_id);
            tracing::debug!(
                "Summon {} linked to owner {} via parent_key",
                real_actor_id,
                owner_id
            );
            return true;
        }

        // A `0x1F` skill object (a Sorcerer's Bittercold Wind, 2920655) names its caster as `07 02 06 <u32>`, but with no
        // legion block after it. The same kind spawned by a boss names the boss or another object: only a player is an owner
        // (Ludra 12-12: 277 Bittercold Winds of one Sorcerer stood as 43-47 bare-id rows when a second Sorcerer joined).
        if kind == 0x1F && mask & 0x0010 != 0 {
            let me = self.data_storage.local_player_id();
            let owner = (cursor.max(3)..packet.len().saturating_sub(3))
                .filter(|&i| packet[i - 3..i] == [0x07, 0x02, 0x06])
                .map(|i| parse_u32_le(packet, i) as i32)
                .find(|&id| id != real_actor_id && (self.data_storage.is_known_player(id) || me == Some(id as i64)));
            if let Some(owner) = owner {
                self.data_storage.register_confirmed_summon_by_id(real_actor_id, owner);
                return true;
            }
        }

        // Fall back to the name the spawn carries: summons and skill-effect
        // entities are both labelled with their caster's character name.
        if let Some(name) = &spawn_name
            && let Some(owner_id) = self.data_storage.find_id_by_nickname(name)
            && owner_id != real_actor_id
        {
            self.data_storage
                .register_confirmed_summon_by_id(real_actor_id, owner_id);
            tracing::trace!(
                "Summon {} linked to owner {} via spawn name '{}'",
                real_actor_id,
                owner_id,
                name
            );
            return true;
        }

        // Last resort for summons: the caster recorded on the entity's own buff
        // block. It reads back as the summon itself for some skills, so `!= self`
        // plus the known-player check keeps that from creating a bogus link.
        if is_summon {
            let owner_id = self.extract_summon_owner_from_spawn(packet, offset);
            if owner_id > 0
                && owner_id != real_actor_id
                && self.data_storage.is_known_player(owner_id)
            {
                self.data_storage
                    .register_confirmed_summon_by_id(real_actor_id, owner_id);
                return true;
            }
        }

        false
    }

    /// Find the `parent_key` a `41 36` spawn declares via `mask & 0x0010`.
    ///
    /// The field sits behind three variable-length subtrees that are impractical
    /// to walk, so we anchor on the owner block that immediately follows it:
    ///
    /// ```text
    /// <parent_key u32 LE> <legion_id u32> <u16 = 0> <u16 server_id> <len u8> <utf8 legion name>
    /// ```
    ///
    /// preceded by the record's `mask & 0x0004` byte, `0x06` or `0x01` (packets_20261126_204704, Abyss: 865 of the
    /// spawns carry `07 02 01` / `47 0x 01` there, e.g. Potato's Water Spirit 20489, and stayed a bare id). Six
    /// independent constraints have to line up at once, which is why this pinned
    /// the owner on 81 of 81 summons in the reference capture with no false
    /// positives — including a Spiritmaster's 54 pets whose owner had never been
    /// named at the time they spawned.
    fn find_spawn_parent_key(&self, packet: &[u8], search_from: usize, self_id: i32) -> Option<i32> {
        let mut i = search_from.max(1);
        while i + 13 <= packet.len() {
            if matches!(packet[i - 1], 0x01 | 0x06)
                && let Some(parent) = parse_spawn_owner_block(packet, i, self_id)
            {
                return Some(parent);
            }
            i += 1;
        }
        None
    }

    fn extract_summon_owner_from_spawn(&self, packet: &[u8], start_offset: usize) -> i32 {
        let anchor: [u8; 8] = [0x80, 0x75, 0xD5, 0x2A, 0xBB, 0x03, 0x00, 0x00];
        let max_search = std::cmp::min(packet.len().saturating_sub(anchor.len()), start_offset + 120);
        for i in start_offset..=max_search {
            if packet[i..].starts_with(&anchor) {
                let owner_info = read_varint(packet, i + anchor.len());
                // Low ids are real (see `is_plausible_entity_id`); the caller
                // additionally requires the result to be a known player.
                if owner_info.length > 0 && (1..=9_999_999).contains(&owner_info.value) {
                    return owner_info.value;
                }
            }
        }
        -1
    }

    fn extract_and_register_mob_type(&self, packet: &[u8], start_offset: usize, real_actor_id: i32) {
        let mut scan_offset = start_offset;
        let max_scan = std::cmp::min(packet.len().saturating_sub(2), start_offset + 60);

        while scan_offset < max_scan {
            if packet[scan_offset] == 0x00
                && (packet[scan_offset + 1] == 0x40 || packet[scan_offset + 1] == 0x00)
                && packet[scan_offset + 2] == 0x02
            {
                if scan_offset >= start_offset + 3 {
                    let b1 = packet[scan_offset - 3] as i32;
                    let b2 = packet[scan_offset - 2] as i32;
                    let b3 = packet[scan_offset - 1] as i32;
                    let mob_type_id = b1 | (b2 << 8) | (b3 << 16);
                    self.data_storage.append_mob(real_actor_id, mob_type_id);

                    // Register boss entities from NPC DB
                    if self.npc_lookup.is_boss(mob_type_id) {
                        self.data_storage.register_boss(real_actor_id);
                    }

                    // Try to extract HP
                    let mut hp_scan = scan_offset + 3;
                    let hp_end = std::cmp::min(packet.len().saturating_sub(2), hp_scan + 64);
                    while hp_scan < hp_end {
                        if packet[hp_scan] == 0x01 {
                            let current_hp = read_varint(packet, hp_scan + 1);
                            if current_hp.length > 0 && current_hp.value > 0 {
                                let max_hp = read_varint(packet, hp_scan + 1 + current_hp.length as usize);
                                if max_hp.length > 0 && max_hp.value >= current_hp.value {
                                    self.data_storage.append_mob_hp(real_actor_id, max_hp.value);
                                    // A boss met again after a wipe comes back full: its spawn is a live HP reading too.
                                    self.data_storage.set_mob_current_hp_at(real_actor_id, current_hp.value, self.packet_time());
                                    break;
                                }
                            }
                        }
                        hp_scan += 1;
                    }
                }
                break;
            }
            scan_offset += 1;
        }
    }

    // ===== ACTOR NAME BINDING =====

    fn parse_actor_name_binding_rules(&self, packet: &[u8]) -> bool {
        let mut i = 0;
        let mut last_anchor: Option<(i32, usize, usize)> = None; // (actor_id, start, end)
        let mut named_actors = HashSet::new();

        while i < packet.len() {
            if packet[i] == 0x36 {
                // Skip spawn opcodes (40/41 36 mob, 44/45 36 player) — the
                // 0x36 family shifted +1 in June 2026.
                if i > 0 && matches!(packet[i - 1], 0x40 | 0x41 | 0x44 | 0x45) {
                    i += 1;
                    continue;
                }
                if i + 1 >= packet.len() {
                    i += 1;
                    continue;
                }
                let actor_info = read_varint(packet, i + 1);
                last_anchor = if actor_info.length > 0 && actor_info.value >= 100 {
                    Some((actor_info.value, i, i + 1 + actor_info.length as usize))
                } else {
                    None
                };
                i += 1;
                continue;
            }

            if packet[i] == 0x07 {
                if let Some(name_info) = self.read_utf8_name(packet, i) {
                    if let Some((actor_id, _, end_idx)) = last_anchor {
                        if !named_actors.contains(&actor_id) {
                            let distance = i as isize - end_idx as isize;
                            if (0..=64).contains(&distance) {
                                if self.register_utf8_nickname(packet, actor_id, name_info.0, name_info.1) {
                                    named_actors.insert(actor_id);
                                    return true;
                                }
                            }
                        }
                    }
                }
            }
            i += 1;
        }
        false
    }

    fn read_utf8_name(&self, packet: &[u8], anchor_index: usize) -> Option<(usize, usize)> {
        let length_index = anchor_index + 1;
        if length_index >= packet.len() {
            return None;
        }
        let name_length = packet[length_index] as usize;
        if !(1..=36).contains(&name_length) {
            return None;
        }
        let name_start = length_index + 1;
        let name_end = name_start + name_length;
        if name_end > packet.len() {
            return None;
        }
        let name_bytes = &packet[name_start..name_end];
        let name = std::str::from_utf8(name_bytes).ok()?;
        let sanitized = sanitize_nickname(name)?;
        if sanitized.is_empty() {
            return None;
        }
        Some((name_start, name_length))
    }

    fn register_utf8_nickname(&self, packet: &[u8], actor_id: i32, name_start: usize, name_length: usize) -> bool {
        if self.data_storage.has_nickname(actor_id) {
            return false;
        }
        if self.data_storage.is_summon(actor_id) {
            return false;
        }
        if name_length == 0 || name_length > 36 {
            return false;
        }
        let name_end = name_start + name_length;
        if name_end > packet.len() {
            return false;
        }
        let name_bytes = &packet[name_start..name_end];
        let name = match std::str::from_utf8(name_bytes) {
            Ok(s) => s,
            Err(_) => return false,
        };
        let sanitized = match sanitize_nickname(name) {
            Some(s) => s,
            None => return false,
        };
        self.data_storage.append_nickname(actor_id, &sanitized);
        true
    }

    // ===== LOOT ATTRIBUTION ACTOR NAME =====

    fn parse_loot_attribution_actor_name(&self, packet: &[u8]) -> bool {
        let mut candidates: std::collections::HashMap<i32, (String, Vec<u8>)> = std::collections::HashMap::new();
        let mut idx = 0;

        while idx + 2 < packet.len() {
            let marker = packet[idx] as u32;
            let marker_next = packet[idx + 1] as u32;
            let is_marker = (0xF0..=0xFF).contains(&marker) && (marker_next == 0x03 || marker_next == 0xA3);

            if is_marker {
                // Scan backward for actor ID
                let mut actor_info: Option<VarIntResult> = None;
                let min_offset = idx.saturating_sub(8);
                for actor_offset in min_offset..idx {
                    if !can_read_varint(packet, actor_offset) {
                        continue;
                    }
                    let candidate = read_varint(packet, actor_offset);
                    if candidate.length <= 0 || actor_offset + candidate.length as usize != idx {
                        continue;
                    }
                    if !(100..=99999).contains(&candidate.value) {
                        continue;
                    }
                    actor_info = Some(candidate);
                    break;
                }

                let actor_info = match actor_info {
                    Some(a) => a,
                    None => { idx += 1; continue; }
                };

                let length_idx = idx + 2;
                if length_idx >= packet.len() {
                    idx += 1;
                    continue;
                }
                let name_length = packet[length_idx] as usize;
                if !(1..=36).contains(&name_length) {
                    idx += 1;
                    continue;
                }
                let name_start = length_idx + 1;
                let name_end = name_start + name_length;
                if name_end > packet.len() {
                    idx += 1;
                    continue;
                }
                let name_bytes = &packet[name_start..name_end];
                let name = match std::str::from_utf8(name_bytes) {
                    Ok(s) => s,
                    Err(_) => { idx = name_end; continue; }
                };
                let sanitized = match sanitize_nickname(name) {
                    Some(s) => s,
                    None => { idx = name_end; continue; }
                };

                let actor_id = actor_info.value;
                let existing = candidates.get(&actor_id);
                if existing.is_none() || name_bytes.len() > existing.unwrap().1.len() {
                    candidates.insert(actor_id, (sanitized, name_bytes.to_vec()));
                }
                idx = name_end;
                continue;
            }
            idx += 1;
        }

        if candidates.is_empty() {
            return false;
        }

        let mut found_any = false;
        let allow_prepopulate = candidates.len() > 1;

        for (actor_id, (name, _)) in &candidates {
            let existing = self.data_storage.get_nickname(*actor_id);
            let has_cjk = name.chars().any(|ch| {
                matches!(unicode_script(ch), UnicodeScript::Han | UnicodeScript::Hangul)
            });

            if !allow_prepopulate && !self.data_storage.actor_appears_in_combat(*actor_id) && !has_cjk {
                if existing.is_none() {
                    self.data_storage.cache_pending_nickname(*actor_id, name);
                }
                continue;
            }

            if existing.is_some() {
                continue;
            }

            self.data_storage.append_nickname(*actor_id, name);
            found_any = true;
        }

        found_any
    }

    // ===== NICKNAME PARSING =====

    fn parsing_nickname(&self, packet: &[u8]) -> bool {
        let mut parsed_any = false;
        let mut search_offset = 0;

        while search_offset + 2 < packet.len() {
            // PATTERN A: E2/E0 07 anchor
            if (packet[search_offset] == 0xE2 || packet[search_offset] == 0xE0)
                && packet[search_offset + 1] == 0x07
            {
                let len_idx = search_offset + 2;
                if len_idx < packet.len() {
                    let name_len = packet[len_idx] as usize;
                    if (2..=36).contains(&name_len) && len_idx + 1 + name_len <= packet.len() {
                        let np = &packet[len_idx + 1..len_idx + 1 + name_len];
                        if let Ok(possible_name) = std::str::from_utf8(np) {
                            if !possible_name.is_empty() && possible_name.chars().next().unwrap().is_alphanumeric() {
                                if let Some(sanitized) = sanitize_nickname(possible_name) {
                                    if sanitized.len() >= 2 {
                                        for v_len in 1..=3usize {
                                            if search_offset < v_len {
                                                continue;
                                            }
                                            let v_start = search_offset - v_len;
                                            if can_read_varint(packet, v_start) {
                                                let v = read_varint(packet, v_start);
                                                if v.length == v_len as i32 && (100..=9_999_999).contains(&v.value) {
                                                    self.data_storage.append_nickname(v.value, &sanitized);
                                                    parsed_any = true;
                                                    search_offset = len_idx + 1 + name_len;
                                                    // Skip guild name
                                                    search_offset = self.skip_guild_name(packet, search_offset);
                                                    break;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // PATTERN B: 0F 1D 37 block anchor
            if search_offset + 2 < packet.len()
                && packet[search_offset] == 0x0F
                && packet[search_offset + 1] == 0x1D
                && packet[search_offset + 2] == 0x37
            {
                let id_offset = search_offset + 3;
                if can_read_varint(packet, id_offset) {
                    let block_actor = read_varint(packet, id_offset);
                    if (100..=9_999_999).contains(&block_actor.value) {
                        let mut block_scan = id_offset + block_actor.length as usize;
                        let block_end = std::cmp::min(packet.len(), block_scan + 500);

                        while block_scan + 3 < block_end {
                            // Stop at terminator. The leading byte changed
                            // 0x06 -> 0x0E in the June 2026 update; accept both.
                            if (packet[block_scan] == 0x06 || packet[block_scan] == 0x0E) && packet[block_scan + 1] == 0x00 && packet[block_scan + 2] == 0x36 {
                                break;
                            }
                            // Name must be preceded by 00 00
                            if packet[block_scan] == 0x00 && packet[block_scan + 1] == 0x00 {
                                let len_idx = block_scan + 2;
                                if len_idx < packet.len() {
                                    let name_len = packet[len_idx] as usize;
                                    if (2..=36).contains(&name_len) && len_idx + 1 + name_len <= packet.len() {
                                        let np = &packet[len_idx + 1..len_idx + 1 + name_len];
                                        if let Ok(possible_name) = std::str::from_utf8(np) {
                                            if !possible_name.is_empty() && possible_name.chars().next().unwrap().is_alphanumeric() {
                                                if let Some(sanitized) = sanitize_nickname(possible_name) {
                                                    if sanitized.len() >= 2 {
                                                        self.data_storage.append_nickname(block_actor.value, &sanitized);
                                                        parsed_any = true;
                                                        break;
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            block_scan += 1;
                        }
                    }
                }
            }

            // PATTERN D: Terminator anchor (04/00 4C)
            if search_offset + 1 < packet.len() {
                let b0 = packet[search_offset] as u32;
                let b1 = packet[search_offset + 1] as u32;

                if (b0 == 0x04 || b0 == 0x00) && b1 == 0x4C {
                    let id_idx = search_offset + 2;
                    if can_read_varint(packet, id_idx) {
                        let player_info = read_varint(packet, id_idx);
                        if player_info.length > 0 && (100..=9_999_999).contains(&player_info.value) {
                            let stop_at = std::cmp::min(packet.len().saturating_sub(2), id_idx + 128);
                            let mut scan_idx = id_idx + player_info.length as usize;

                            while scan_idx < stop_at {
                                // Terminator: leading byte changed 0x06 -> 0x0E
                                // in the June 2026 update; accept both.
                                if (packet[scan_idx] == 0x06 || packet[scan_idx] == 0x0E)
                                    && packet[scan_idx + 1] == 0x00
                                    && packet[scan_idx + 2] == 0x36
                                {
                                    // Look backwards for name
                                    for test_len in 2..=36usize {
                                        if scan_idx < test_len + 1 + id_idx {
                                            continue;
                                        }
                                        let len_byte_idx = scan_idx - test_len - 1;
                                        if len_byte_idx <= id_idx {
                                            continue;
                                        }
                                        let possible_len = packet[len_byte_idx] as usize;
                                        if possible_len == test_len {
                                            let np = &packet[len_byte_idx + 1..len_byte_idx + 1 + test_len];
                                            if let Ok(possible_name) = std::str::from_utf8(np) {
                                                if !possible_name.is_empty() && possible_name.chars().next().unwrap().is_alphanumeric() {
                                                    if let Some(sanitized) = sanitize_nickname(possible_name) {
                                                        if sanitized.len() >= 2 {
                                                            // Try to find earlier name (player name vs guild)
                                                            let before_name = self.find_name_before(
                                                                packet, len_byte_idx,
                                                                id_idx + player_info.length as usize,
                                                            );
                                                            let final_name = before_name.unwrap_or(sanitized);
                                                            self.data_storage.append_nickname(player_info.value, &final_name);
                                                            parsed_any = true;
                                                            search_offset = scan_idx;
                                                            break;
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    break;
                                }
                                scan_idx += 1;
                            }
                        }
                    }
                }
            }

            search_offset += 1;
        }
        parsed_any
    }

    fn find_name_before(&self, packet: &[u8], before_idx: usize, min_idx: usize) -> Option<String> {
        for test_len in 2..=36usize {
            for gap in 0..=1usize {
                if before_idx < gap + test_len + 1 {
                    continue;
                }
                let name_len_idx = before_idx - gap - test_len - 1;
                if name_len_idx < min_idx {
                    continue;
                }
                let possible_len = packet[name_len_idx] as usize;
                if possible_len != test_len {
                    continue;
                }
                let np = &packet[name_len_idx + 1..name_len_idx + 1 + test_len];
                if let Ok(possible_name) = std::str::from_utf8(np) {
                    if possible_name.is_empty() || !possible_name.chars().next().unwrap().is_alphanumeric() {
                        continue;
                    }
                    if let Some(sanitized) = sanitize_nickname(possible_name) {
                        if sanitized.len() >= 2 {
                            return Some(sanitized);
                        }
                    }
                }
            }
        }
        None
    }

    fn skip_guild_name(&self, packet: &[u8], start_index: usize) -> usize {
        if start_index >= packet.len() {
            return start_index;
        }
        let mut offset = start_index;
        if packet[offset] == 0x00 {
            offset += 1;
            if offset >= packet.len() {
                return offset;
            }
        }
        let length = packet[offset] as usize;
        if !(1..=36).contains(&length) {
            return offset;
        }
        let name_start = offset + 1;
        let name_end = name_start + length;
        if name_end > packet.len() {
            return offset;
        }
        if std::str::from_utf8(&packet[name_start..name_end]).is_err() {
            return offset;
        }
        name_end
    }

    // ===== EMBEDDED DAMAGE PACKET =====

    fn try_parse_embedded_damage_packet(&mut self, packet: &[u8]) -> bool {
        if packet.len() < 6 {
            return false;
        }
        let mut parsed_any = false;
        let mut search_offset = 0;

        while search_offset + 1 < packet.len() {
            if packet[search_offset] != 0x04 || packet[search_offset + 1] != 0x38 {
                search_offset += 1;
                continue;
            }

            let _remaining_size = packet.len() - search_offset;
            let raw_key = to_hex_range(packet, search_offset, std::cmp::min(search_offset + 64, packet.len()));
            if self.seen_embedded_hexes.contains(&raw_key) {
                search_offset += 1;
                continue;
            }

            let mut headless = vec![0xFF, 0x01];
            headless.extend_from_slice(&packet[search_offset..]);

            if self.parsing_damage_inner(&headless, false, true) {
                self.seen_embedded_hexes.insert(raw_key);
                parsed_any = true;
                search_offset += 2;
            } else {
                search_offset += 1;
            }
        }
        parsed_any
    }

    // ===== DAMAGE PARSING =====

    fn parsing_damage(&mut self, packet: &[u8], allow_embedded_scan: bool, require_trusted: bool) -> bool {
        self.parsing_damage_inner(packet, allow_embedded_scan, require_trusted)
    }

    fn parsing_damage_inner(&mut self, packet: &[u8], allow_embedded_scan: bool, require_trusted: bool) -> bool {
        let length_info = read_varint(packet, 0);
        if length_info.length < 0 {
            return false;
        }
        let mut offset = length_info.length as usize;

        if offset >= packet.len() || offset + 1 >= packet.len() {
            return false;
        }

        // STRICT GATEKEEPER: 04 38
        if packet[offset] != 0x04 || packet[offset + 1] != 0x38 {
            if allow_embedded_scan {
                return self.try_parse_embedded_damage_packet(packet);
            }
            return false;
        }
        offset += 2;

        let mut parsed_any = false;
        let mask = 0x0F;

        while offset < packet.len() {
            let _checkpoint = offset;

            // Chained hit marker
            let mut is_chained = false;
            if offset + 1 < packet.len() && packet[offset] == 0x01 && packet[offset + 1] == 0x00 {
                offset += 2;
                is_chained = true;
            }

            if parsed_any && !is_chained {
                break;
            }

            // Target. `>= 100` is a resync gate for the varint walk, not a real
            // protocol bound — the game does hand out sub-100 entity ids, and a
            // player who draws one had every hit they took (and dealt, below)
            // silently dropped. Ids a spawn or identity record has confirmed are
            // let through; unconfirmed small values still bail out, so the gate
            // keeps doing its job.
            let target_value = match try_read_varint(packet, &mut offset) {
                Some(v) if self.data_storage.is_plausible_entity_id(v) => v,
                _ => { break; }
            };

            // Switch value
            let switch_value = match try_read_varint(packet, &mut offset) {
                Some(v) => v,
                None => break,
            };
            let and_result = switch_value & mask;

            if !(4..=7).contains(&and_result) {
                break;
            }

            // Unused flag
            if try_read_varint(packet, &mut offset).is_none() { break; }

            // Actor (same gate as the target above).
            let actor_value = match try_read_varint(packet, &mut offset) {
                Some(v) if self.data_storage.is_plausible_entity_id(v) => v,
                _ => { break; }
            };

            // Exact 4-byte skill ID
            if offset + 4 > packet.len() {
                break;
            }
            let mut exact_skill_code = i64::from(packet[offset] as u32)
                | (i64::from(packet[offset + 1] as u32) << 8)
                | (i64::from(packet[offset + 2] as u32) << 16)
                | (i64::from(packet[offset + 3] as u32) << 24);
            offset += 4;

            // Theostone raw item IDs
            if (3_000_000..=3_099_999).contains(&exact_skill_code) {
                exact_skill_code = exact_skill_code * 10 + 1;
            }

            if !(1..=299_999_999).contains(&exact_skill_code) {
                break;
            }

            // A 7-digit NPC skill: a mob's hit, booked as damage taken (`append_damage`), then the record ends the
            // parse as it always did, and counts as nothing parsed so the other readers still look at the packet.
            let npc_skill = (1_000_000..=9_999_999).contains(&exact_skill_code);

            // Skip 1-byte UID field
            if offset < packet.len() {
                offset += 1;
            }

            let dummy_type = match try_read_varint(packet, &mut offset) {
                Some(v) => v,
                None => break,
            };
            let damage_type = dummy_type as u8;

            let temp_v: usize = match and_result {
                5 => 12,
                6 => 10,
                7 => 14,
                _ => 8,
            };

            // Special damage flags. Per the 2026-06 layout, the block after the
            // skill code is: <damage_type/crit> <modifications byte> 00 <direction byte>.
            let mut specials = Vec::new();
            if [5, 6, 7].contains(&and_result) && offset < packet.len() {
                // Modifications byte = attack-quality flags. Confirmed against the
                // game combat log: Perfect=0x04 (15,276 [Perfect Critical]),
                // Double=0x08 (60,876 [Double Critical]); 0x0c = Perfect+Double.
                // Parry/Smite/PowerShard follow the same contiguous shift (inferred).
                let mods = packet[offset] as u32;
                if mods & 0x02 != 0 { specials.push(SpecialDamage::Parry); }
                if mods & 0x04 != 0 { specials.push(SpecialDamage::Perfect); }
                if mods & 0x08 != 0 { specials.push(SpecialDamage::Double); }
                if mods & 0x20 != 0 { specials.push(SpecialDamage::Smite); }
                if mods & 0x40 != 0 { specials.push(SpecialDamage::PowerShard); }
                // Direction byte (2 later) = positional enum, NOT the modifications
                // byte. Confirmed against the game combat log: 0x00 = no positional
                // tag (untagged/parried hits), 0x01 = Back (12,030 [Back]),
                // 0x02 = Front (14,561 [Front], 28,421 [Front Critical]).
                if offset + 2 < packet.len() {
                    match packet[offset + 2] {
                        0x01 => specials.push(SpecialDamage::Back),
                        0x02 => specials.push(SpecialDamage::Frontal),
                        _ => {}
                    }
                }
            }
            if damage_type == 3 {
                specials.push(SpecialDamage::Critical);
            }

            offset += temp_v;
            if offset >= packet.len() {
                break;
            }

            // Struct data extraction
            let mut first_value = match try_read_varint(packet, &mut offset) {
                Some(v) => v,
                None => break,
            };
            let mut after_first_offset = offset;
            let mut second_value = match try_read_varint(packet, &mut offset) {
                Some(v) => v,
                None => break,
            };

            // Post-2026-06 layout shift: these records now carry a leading zero
            // pad plus a POWER SCALAR ahead of the real value, so the damage lands
            // one varint later than the parser historically expected. A
            // `first_value` of 0 is that pad — realign by one varint (first <- the
            // scalar, second <- the real value). Verified live: a Power Burst crit
            // read the scalar instead of its true 60876, which sits in this next
            // varint.
            //
            // The scalar is not a constant marker (as this once assumed): it is
            // the actor's damage multiplier in hundredths of a percent — mobs read
            // 10000 (= 100.00%), geared players 16000-22000 — and it shifts with
            // buffs. Crucially a summon inherits its OWNER's value, which is what
            // `note_power_scalar` records it for; see
            // `DpsCalculator::infer_summon_owners`.
            if first_value == 0 {
                let after_second_offset = offset;
                if let Some(third) = try_read_varint(packet, &mut offset) {
                    first_value = second_value;
                    after_first_offset = after_second_offset;
                    second_value = third;
                }
            }

            let first_is_damage = should_treat_first_value_as_damage(first_value, second_value, and_result, damage_type as i32);

            // When the damage is in `second_value`, `first_value` is the actor's
            // power scalar (see above). Recorded per actor so a summon whose spawn
            // packet never arrived can still be tied to its owner.
            if !npc_skill && !first_is_damage && (1_000..=200_000).contains(&first_value) {
                self.data_storage.note_power_scalar(actor_value, first_value);
            }

            let mut final_damage = if first_is_damage {
                offset = after_first_offset;
                first_value
            } else {
                second_value
            };

            // Multi-hit extra field
            if (switch_value & 0x30) == 0x30 && offset < packet.len() {
                try_read_varint(packet, &mut offset);
            }

            let mut hit_count = 0;
            let pre_hit_offset = offset;

            if offset < packet.len() {
                let is_marker_next = offset + 1 < packet.len()
                    && packet[offset + 1] == 0x00
                    && (1..=7).contains(&(packet[offset] as i32));

                if !is_marker_next {
                    if let Some(peek_val) = try_read_varint(packet, &mut offset) {
                        if (0..=25).contains(&peek_val) {
                            hit_count = peek_val;
                        } else {
                            let is_marker_after = offset + 1 < packet.len()
                                && packet[offset + 1] == 0x00
                                && (1..=7).contains(&(packet[offset] as i32));
                            if !is_marker_after {
                                if let Some(actual) = try_read_varint(packet, &mut offset) {
                                    if (0..=25).contains(&actual) {
                                        hit_count = actual;
                                    } else {
                                        offset = pre_hit_offset;
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if final_damage < 0 || final_damage > 99_999_999 {
                break;
            }

            // Extract multi-hits
            let mut multi_hit_count = 0;
            let mut multi_hit_damage: i32 = 0;
            let mut first_multi_hit_value: Option<i32> = None;
            let mut all_multi_hits_match = true;

            if hit_count > 0 && offset < packet.len() {
                let safe_max = std::cmp::min(hit_count, 25);
                let multi_hit_cap = std::cmp::max(final_damage, 500_000);
                let mut hits_read = 0;

                while hits_read < safe_max && offset < packet.len() {
                    let is_marker_next = offset + 1 < packet.len()
                        && packet[offset + 1] == 0x00
                        && (1..=7).contains(&(packet[offset] as i32));
                    let is_next_packet = offset + 1 < packet.len()
                        && packet[offset] == 0x04
                        && packet[offset + 1] == 0x38;

                    if is_marker_next || is_next_packet {
                        break;
                    }

                    let hit_value = match try_read_varint(packet, &mut offset) {
                        Some(v) => v,
                        None => break,
                    };

                    if hit_value > multi_hit_cap || hit_value < 50 {
                        multi_hit_damage = 0;
                        first_multi_hit_value = None;
                        all_multi_hits_match = true;
                        break;
                    }

                    match first_multi_hit_value {
                        None => first_multi_hit_value = Some(hit_value),
                        Some(fv) if fv != hit_value => all_multi_hits_match = false,
                        _ => {}
                    }

                    // Up to 25 hits of up to ~99M each overflows i32 and wraps negative.
                    multi_hit_damage = multi_hit_damage.saturating_add(hit_value);
                    hits_read += 1;
                }
                multi_hit_count = hits_read;
            }

            if switch_value == 54 && hit_count > multi_hit_count && multi_hit_count == 1 {
                if let Some(fv) = first_multi_hit_value {
                    if all_multi_hits_match {
                        multi_hit_count = hit_count;
                        multi_hit_damage = fv.saturating_mul(hit_count);
                    }
                }
            }

            if should_use_repeated_hit_damage(switch_value, second_value, multi_hit_count, first_multi_hit_value, all_multi_hits_match) {
                final_damage = first_multi_hit_value.unwrap();
            }

            if multi_hit_count > 0 && multi_hit_damage > 0 && final_damage > multi_hit_damage {
                final_damage -= multi_hit_damage;
            }

            // Compact skill context handling
            let pending = self.pending_compact_skill_context.clone();
            let aggregated_compact = pending.as_ref().is_some_and(|ctx| {
                exact_skill_code as i32 == 99_745_942
                    && actor_value == ctx.actor_id
                    && hit_count > 1
                    && multi_hit_damage > 0
                    && second_value > multi_hit_damage
            });

            let raw_for_spec = if aggregated_compact {
                pending.as_ref().unwrap().skill_raw
            } else {
                exact_skill_code as i32
            };
            let spec_flags = decode_spec_flags(raw_for_spec);
            let resolved_skill_code = if aggregated_compact {
                pending.as_ref().unwrap().skill_raw
            } else {
                self.normalize_skill_id(exact_skill_code as i32)
            };

            if aggregated_compact {
                final_damage = second_value - multi_hit_damage;
                self.pending_compact_skill_context = None;
            }

            // Heal/life-steal suffix: [0x03, 0x00] marker + HealAmount VarInt
            let mut heal_amount = 0;
            if offset + 1 < packet.len()
                && packet[offset] == 0x03
                && packet[offset + 1] == 0x00
            {
                offset += 2;
                if let Some(heal_val) = try_read_varint(packet, &mut offset) {
                    if heal_val > 0 && heal_val < 10_000_000 {
                        heal_amount = heal_val;
                    }
                }
            }

            if require_trusted && !self.is_trusted_recovered_damage_shape(actor_value, target_value, dummy_type as u8, final_damage, resolved_skill_code) {
                break;
            }

            // Only a mob's own hit goes on from an NPC skill record (`append_damage` books it on a player as damage taken).
            let forward = !npc_skill || (self.data_storage.is_mob(actor_value) && !self.data_storage.is_summon(actor_value));
            if actor_value != target_value && forward {
                let mut pdp = ParsedDamagePacket::new();
                if let Some(ts) = self.override_timestamp {
                    pdp.set_timestamp(ts);
                }
                pdp.set_target_id(target_value);
                pdp.set_actor_id(actor_value);
                pdp.set_skill_code(resolved_skill_code);
                pdp.set_spec_flags(spec_flags);
                pdp.set_type(dummy_type);
                pdp.set_specials(specials);
                pdp.set_multi_hit_count(multi_hit_count);
                pdp.set_multi_hit_damage(multi_hit_damage);
                pdp.set_heal_amount(heal_amount);
                pdp.set_damage(final_damage);
                pdp.set_hex_payload(to_hex(packet));

                self.data_storage.append_damage(pdp);
            } else if !npc_skill && final_damage > 1 && self.data_storage.is_known_player(actor_value) {
                // Self-cast `04 38` record from a known player: an instant SELF-HEAL
                // (Radiant Recovery / Absolution / Healing Light etc.). The general
                // parser drops actor==target as self-damage, but for these records the
                // `E6 6F` field is read as first_value and the real heal lands in
                // second_value, so `final_damage` is the correct heal amount. Recording
                // it as healing makes the HEAL view capture instant self-heals, not just
                // HoTs. (The cast-marker variant breaks out earlier on its and_result.)
                self.data_storage
                    .append_heal(actor_value, actor_value, resolved_skill_code, final_damage as i64, false);
            }
            if npc_skill {
                break;
            }

            parsed_any = true;
        }

        parsed_any
    }

    fn extract_pending_compact_skill_context(&self, packet: &[u8]) -> Option<PendingCompactSkillContext> {
        let length_info = read_varint(packet, 0);
        if length_info.length <= 0 || length_info.length as usize >= packet.len() {
            return None;
        }
        let body = &packet[length_info.length as usize..];

        // Find marker: 08 3B/3D 38 00 00
        let mut marker_index: Option<usize> = None;
        for idx in 0..body.len().saturating_sub(4) {
            if body[idx] == 0x08
                && (body[idx + 1] == 0x3B || body[idx + 1] == 0x3D)
                && body[idx + 2] == 0x38
                && body[idx + 3] == 0x00
                && body[idx + 4] == 0x00
            {
                marker_index = Some(idx);
                break;
            }
        }
        let marker_index = marker_index?;

        // Find compact opcode 38
        let mut compact_opcode: Option<usize> = None;
        for idx in (marker_index + 5)..body.len() {
            if body[idx] == 0x38 {
                compact_opcode = Some(idx);
                break;
            }
        }
        let compact_opcode = compact_opcode?;
        if compact_opcode + 2 >= body.len() {
            return None;
        }

        let actor_info = read_varint(body, compact_opcode + 1);
        if actor_info.length <= 0 || actor_info.value < 100 {
            return None;
        }

        let uid_offset = compact_opcode + 1 + actor_info.length as usize;
        if uid_offset >= body.len() {
            return None;
        }
        let skill_offset = uid_offset + 1;
        if skill_offset + 3 > body.len() {
            return None;
        }

        let mut candidates = Vec::new();
        if skill_offset + 4 <= body.len() {
            let full_skill = parse_u32_le(body, skill_offset) as i32;
            candidates.push(full_skill);
        }
        let compact_skill = (body[skill_offset] as i32)
            | ((body[skill_offset + 1] as i32) << 8)
            | ((body[skill_offset + 2] as i32) << 16);
        candidates.push(compact_skill);

        for candidate in candidates {
            if self.is_known_skill_code(candidate) {
                return Some(PendingCompactSkillContext {
                    actor_id: actor_info.value,
                    skill_raw: self.normalize_skill_id(candidate),
                });
            }
        }
        None
    }

    // ===== HELPERS =====

    fn normalize_skill_id(&self, raw: i32) -> i32 {
        if (30_000_000..=30_999_999).contains(&raw) {
            return raw;
        }
        let base = raw - (raw % 10000);
        let base_name = self.skill_lookup.get_skill_name(base);
        if base_name.is_empty() {
            return raw;
        }
        let raw_name = self.skill_lookup.get_skill_name(raw);
        if raw_name.is_empty() {
            return base;
        }
        if raw_name != base_name {
            return raw;
        }
        base
    }

    fn is_known_skill_code(&self, skill_code: i32) -> bool {
        if !is_valid_skill_code(skill_code) {
            return false;
        }
        let normalized = self.normalize_skill_id(skill_code);
        if !is_valid_skill_code(normalized) {
            return false;
        }
        if (30_000_000..=30_999_999).contains(&normalized) {
            return true;
        }
        !self.skill_lookup.get_skill_name(normalized).is_empty()
            || !self.skill_lookup.get_skill_name(skill_code).is_empty()
    }

    fn is_trusted_recovered_damage_shape(&self, actor_id: i32, target_id: i32, damage_type: u8, damage: i32, skill_code: i32) -> bool {
        if actor_id == target_id || !(1..=3).contains(&(damage_type as i32)) || damage <= 0 {
            return false;
        }
        self.is_known_skill_code(skill_code)
    }
}

// ===== FREE FUNCTIONS =====

/// Physical size of a framed packet from its length varint (0 = invalid).
fn packet_size(len: VarIntResult) -> usize {
    (len.value - 4 + len.length).max(0) as usize
}

pub fn read_varint(bytes: &[u8], offset: usize) -> VarIntResult {
    let mut value: i32 = 0;
    let mut shift = 0;
    let mut count = 0;

    loop {
        if offset + count >= bytes.len() {
            return VarIntResult::invalid();
        }

        let byte_val = bytes[offset + count] as u32;
        count += 1;

        value |= ((byte_val & 0x7F) as i32) << shift;

        if byte_val & 0x80 == 0 {
            return VarIntResult { value, length: count as i32 };
        }

        shift += 7;
        if shift >= 32 {
            return VarIntResult::invalid();
        }
    }
}

fn try_read_varint(bytes: &[u8], offset: &mut usize) -> Option<i32> {
    let result = read_varint(bytes, *offset);
    if result.length <= 0 {
        return None;
    }
    *offset += result.length as usize;
    if result.value < 0 { None } else { Some(result.value) }
}

fn can_read_varint(bytes: &[u8], offset: usize) -> bool {
    if offset >= bytes.len() {
        return false;
    }
    let mut idx = offset;
    let mut count = 0;
    while idx < bytes.len() && count < 5 {
        let byte_val = bytes[idx] as u32;
        if byte_val & 0x80 == 0 {
            return true;
        }
        idx += 1;
        count += 1;
    }
    false
}

fn parse_u32_le(data: &[u8], offset: usize) -> u32 {
    u32::from_le_bytes([
        data[offset], data[offset + 1], data[offset + 2], data[offset + 3],
    ])
}

fn is_valid_skill_code(skill_code: i32) -> bool {
    (1..=299_999_999).contains(&skill_code)
}

fn decode_spec_flags(raw: i32) -> [bool; 5] {
    let mut result = [false; 5];
    if (30_000_000..=30_999_999).contains(&raw) {
        return result;
    }
    let mut suffix = (raw % 10000) / 10;
    if suffix <= 0 {
        return result;
    }
    while suffix > 0 {
        let slot = suffix % 10;
        if slot < 1 || slot > 5 {
            return [false; 5];
        }
        result[(slot - 1) as usize] = true;
        suffix /= 10;
    }
    result
}

fn should_treat_first_value_as_damage(first_value: i32, second_value: i32, and_result: i32, damage_type: i32) -> bool {
    if !(1_000..=99_999_999).contains(&first_value) { return false; }
    if !(0..=25).contains(&second_value) { return false; }
    if first_value > 5_000_000 { return false; }
    and_result == 6 && damage_type == 3
}

fn should_use_repeated_hit_damage(switch_value: i32, encoded_damage: i32, multi_hit_count: i32, first_multi_hit_value: Option<i32>, all_match: bool) -> bool {
    let repeated = match first_multi_hit_value {
        Some(v) => v,
        None => return false,
    };
    if switch_value != 54 { return false; }
    if multi_hit_count <= 0 || !all_match { return false; }
    let main_component = encoded_damage - multi_hit_count * repeated;
    if main_component > repeated { return false; }
    encoded_damage / 10 == repeated
}

/// Decode the body of a `02 97` party roster packet. `at` is the first byte
/// after the opcode. Returns the members that parsed cleanly, or `None` if the
/// header does not look like a roster (the opcode is scanned for in raw byte
/// streams, so the header checks double as the false-positive filter).
/// See `StreamProcessor::scan_party_roster` for the layout.
#[allow(clippy::type_complexity)]
fn parse_party_roster_at(
    data: &[u8],
    at: usize,
) -> Option<(Vec<(String, crate::combat::data_storage::PartyMember)>, bool)> {
    use crate::combat::data_storage::PartyMember;

    let mut o = at.checked_add(4)?; // party_key u32
    let name_len = *data.get(o)? as usize;
    o += 1;
    // 24 characters at up to 4 bytes each: a Cyrillic party name ("Nemedlenny start healer / chant") is 48.
    if !(1..=96).contains(&name_len) {
        return None;
    }
    std::str::from_utf8(data.get(o..o + name_len)?).ok()?;
    o += name_len;

    let party_size = *data.get(o)? as usize;
    o += 1;
    if !(1..=12).contains(&party_size) {
        return None;
    }
    o += 4 + 2 + 8 + 3; // dungeon_id, 2 pad, leader_dbid, 3 pad
    let count_info = read_varint(data, o);
    if count_info.length <= 0 || !(1..=12).contains(&count_info.value) {
        return None;
    }
    o += count_info.length as usize;

    let mut members = Vec::new();
    let mut complete = false;
    for index in 0..count_info.value {
        if o + 20 > data.len() {
            break;
        }
        let slot = data[o + 1];
        o += 2; // presence_mask, slot
        let dbid = u64::from_le_bytes(data.get(o..o + 8)?.try_into().ok()?);
        o += 8;
        let server_id = (dbid >> 48) as u16;
        let nick_len = *data.get(o)? as usize;
        o += 1;
        // An empty name is a vacant slot. Those records are short and the ones
        // after them are all vacant too, so the roster ends here.
        if nick_len == 0 {
            complete = true;
            break;
        }
        if nick_len > 40 || o + nick_len > data.len() {
            break;
        }
        let nickname = match std::str::from_utf8(&data[o..o + nick_len]) {
            Ok(s) => s.to_string(),
            Err(_) => break,
        };
        o += nick_len;
        if o + 12 > data.len() {
            break;
        }
        o += 4; // unnamed u32
        let level = parse_u32_le(data, o) as i32;
        o += 4;
        if !(1..=200).contains(&level) {
            break;
        }
        let gear_score = parse_u32_le(data, o) as i32;
        o += 4;
        if !(0..=1_000_000).contains(&gear_score) {
            break;
        }

        // The stretch between the gear score and combat power is not fixed
        // width — the same roster can carry an extra byte for one member and not
        // another, and a party-state change widens every record's tail. Anchor
        // on the member's world id instead: it is repeated here as a u16 and we
        // already know its value from the top half of `dbid`. Combat power then
        // sits a fixed distance past it.
        // Your own record can carry a different world id there than in its `dbid` (packets_20261212_220332: dbid
        // top `0x090f`, tail `ff ff 08 d7 10 04`): the anchor then fails, so fall back to the shape of the stretch.
        let Some(power_at) = find_u16(data, o, o + 10, server_id)
            .map(|anchor| anchor + 2 + 2 + 1) // world id, a second u16, one tag byte
            .or_else(|| find_combat_power(data, o))
        else {
            break;
        };
        o = power_at;
        let combat_power = u64::from_le_bytes(data.get(o..o + 8)?.try_into().ok()?);
        o += 8;
        if combat_power > 100_000_000 {
            break;
        }

        members.push((
            nickname,
            PartyMember {
                slot,
                level,
                gear_score,
                combat_power: combat_power as i64,
                server_id,
            },
        ));

        if index + 1 == count_info.value {
            complete = true;
            break;
        }
        // The record tail is likewise variable, so re-acquire the next member by
        // its header: the following slot number, a world id in the top of its
        // dbid, and a decodable name right behind it.
        match find_next_member(data, o, slot.wrapping_add(1)) {
            Some(next) => o = next,
            None => {
                // The rest of a party with free seats: vacant slots are all zeros, the roster is whole.
                complete = vacant_slot_follows(data, o, slot.wrapping_add(1));
                break;
            }
        }
    }
    if members.is_empty() {
        return None;
    }
    Some((members, complete))
}

/// A vacant seat in the next 32 bytes: `<mask 0> <slot> <eight zero bytes>`.
fn vacant_slot_follows(data: &[u8], from: usize, slot: u8) -> bool {
    (from..from + 32).any(|i| data.get(i..i + 10).is_some_and(|b| b[0] == 0 && b[1] == slot && b[2..].iter().all(|&x| x == 0)))
}

/// Where the combat power sits when the world id anchor is missing: the first spot in `data[from..from + 10]` that
/// reads `<u16> <u16> <tag u8 <= 8> <u64 power, 1..=100M>`.
fn find_combat_power(data: &[u8], from: usize) -> Option<usize> {
    (from..=from + 10).find_map(|p| {
        let power = u64::from_le_bytes(data.get(p + 5..p + 13)?.try_into().ok()?);
        (*data.get(p + 4)? <= 8 && (1..=100_000_000).contains(&power)).then_some(p + 5)
    })
}

/// Find a little-endian `u16` equal to `wanted` in `data[from..to]`.
fn find_u16(data: &[u8], from: usize, to: usize, wanted: u16) -> Option<usize> {
    let end = to.min(data.len().saturating_sub(2));
    (from..=end).find(|&i| u16::from_le_bytes([data[i], data[i + 1]]) == wanted)
}

/// Re-acquire the start of the next party member record by its header shape:
/// `<mask u8> <slot u8> <dbid u64> <name_len u8> <utf8 name>`, where the slot is
/// known and the top `u16` of the dbid is a plausible world id.
fn find_next_member(data: &[u8], from: usize, expected_slot: u8) -> Option<usize> {
    let end = (from + 32).min(data.len().saturating_sub(12));
    for i in from..=end {
        if data[i + 1] != expected_slot {
            continue;
        }
        let server_id = u16::from_le_bytes([data[i + 8], data[i + 9]]);
        if server_id == 0 || server_id > 9_999 {
            continue;
        }
        let name_len = data[i + 10] as usize;
        if name_len == 0 || name_len > 40 || i + 11 + name_len > data.len() {
            continue;
        }
        if std::str::from_utf8(&data[i + 11..i + 11 + name_len]).is_err() {
            continue;
        }
        return Some(i);
    }
    None
}

/// Validate the owner block that follows a spawn's `parent_key` and return the
/// parent id. See `StreamProcessor::find_spawn_parent_key`.
///
/// ```text
/// <parent_key u32 LE> <legion_id u32> <u16 = 0> <u16 server_id> <len u8> <utf8 legion name>
/// ```
fn parse_spawn_owner_block(packet: &[u8], at: usize, self_id: i32) -> Option<i32> {
    if at + 13 > packet.len() {
        return None;
    }
    let parent = parse_u32_le(packet, at);
    if parent == 0 || parent > 9_999_999 || parent as i32 == self_id {
        return None;
    }
    // Two-byte pad that is always zero, then a plausible world id.
    if u16::from_le_bytes([packet[at + 8], packet[at + 9]]) != 0 {
        return None;
    }
    let server_id = u16::from_le_bytes([packet[at + 10], packet[at + 11]]);
    if server_id == 0 || server_id > 9_999 {
        return None;
    }
    let name_len = packet[at + 12] as usize;
    if name_len > 40 || at + 13 + name_len > packet.len() {
        return None;
    }
    // A legion-less owner has an empty name here; anything else must decode.
    std::str::from_utf8(&packet[at + 13..at + 13 + name_len]).ok()?;
    Some(parent as i32)
}

fn find_pattern(data: &[u8], start: usize, pattern: &[u8]) -> Option<usize> {
    if data.len() < pattern.len() + start {
        return None;
    }
    for i in start..=data.len() - pattern.len() {
        if data[i..i + pattern.len()] == *pattern {
            return Some(i);
        }
    }
    None
}

fn to_hex_range(bytes: &[u8], start: usize, end: usize) -> String {
    let s = start.min(bytes.len());
    let e = end.min(bytes.len());
    bytes[s..e].iter().map(|b| format!("{:02X}", b)).collect::<Vec<_>>().join(" ")
}

fn to_hex(bytes: &[u8]) -> String {
    to_hex_range(bytes, 0, bytes.len())
}

/// A masked identity record at `i` (`33 36` self, `44/45 36` another player):
/// `<opcode 2B> <entity_id varint> <mask1 u32 LE> <mask2 u8> [mask2 & 0x01] <len u8><utf8 name>`.
/// The name is present exactly when bit 0 of `mask2` is set; the other bits vary with whatever else the record
/// carries (reading the bit, not literal mask bytes, survived the patches that changed them). Returns the entity,
/// the name and where the record's name ends.
fn masked_identity_at(data: &[u8], i: usize) -> Option<(i32, String, usize)> {
    let id = read_varint(data, i + 2);
    if id.length <= 0 || !(1..=9_999_999).contains(&id.value) {
        return None;
    }
    let mask2_idx = i + 2 + id.length as usize + 4;
    if mask2_idx + 1 >= data.len() || data[mask2_idx] & 0x01 == 0 {
        return None;
    }
    let name_len = data[mask2_idx + 1] as usize;
    let end = mask2_idx + 2 + name_len;
    if !(2..=36).contains(&name_len) || end > data.len() {
        return None;
    }
    let raw = std::str::from_utf8(&data[mask2_idx + 2..end]).ok()?;
    // The whole field must be one clean name: sanitize_nickname stops at the first non-name character, so a
    // shorter result means we landed mid-record rather than on a real name string.
    let name = sanitize_nickname(raw).filter(|s| s.len() == name_len)?;
    Some((id.value, name, end))
}

fn sanitize_nickname(nickname: &str) -> Option<String> {
    let trimmed = nickname.split('\0').next().unwrap_or("").trim();
    if trimmed.is_empty() {
        return None;
    }
    let mut result = String::new();
    let mut only_numbers = true;
    let mut has_cjk = false;

    for ch in trimmed.chars() {
        if !ch.is_alphanumeric() {
            if result.is_empty() {
                return None;
            }
            break;
        }
        if ch == '\u{FFFD}' {
            if result.is_empty() {
                return None;
            }
            break;
        }
        if ch.is_control() {
            if result.is_empty() {
                return None;
            }
            break;
        }
        result.push(ch);
        if ch.is_alphabetic() {
            only_numbers = false;
        }
        if is_cjk_char(ch) {
            has_cjk = true;
        }
    }

    if result.is_empty() || only_numbers {
        return None;
    }

    if result.chars().count() < 2 && !has_cjk {
        return None;
    }

    Some(result)
}

fn is_cjk_char(ch: char) -> bool {
    let cp = ch as u32;
    // CJK Unified Ideographs
    (0x4E00..=0x9FFF).contains(&cp)
    // Hangul Syllables
    || (0xAC00..=0xD7AF).contains(&cp)
    // CJK Extension A/B
    || (0x3400..=0x4DBF).contains(&cp)
    || (0x20000..=0x2A6DF).contains(&cp)
    // Hangul Jamo
    || (0x1100..=0x11FF).contains(&cp)
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum UnicodeScript {
    Han,
    Hangul,
    Other,
}

fn unicode_script(ch: char) -> UnicodeScript {
    let cp = ch as u32;
    if (0x4E00..=0x9FFF).contains(&cp) || (0x3400..=0x4DBF).contains(&cp) || (0x20000..=0x2A6DF).contains(&cp) {
        UnicodeScript::Han
    } else if (0xAC00..=0xD7AF).contains(&cp) || (0x1100..=0x11FF).contains(&cp) {
        UnicodeScript::Hangul
    } else {
        UnicodeScript::Other
    }
}

#[cfg(test)]
mod moving_mob_tests {
    use super::*;

    const ME: i32 = 1000;
    const MOB: i32 = 5001;

    /// Taiwan report: "the meter stops counting when a normal mob moves". A
    /// mob's position update is `23 36 <mob id> <coordinates…>`, and the loose
    /// name scanners treat any `36 <id>` followed within 64 bytes by
    /// `07 <len> <text>` as "this entity is called <text>". Coordinate bytes
    /// that happen to spell `07 02 'A' 'b'` then named the mob, which made it a
    /// "player" hit by us, so it left the PVE/boss views and was booked as
    /// PvP damage (earlier: purged as friendly fire). A mob (spawned as an NPC)
    /// must never take a fuzzy name.
    #[test]
    fn mob_position_bytes_never_turn_the_mob_into_a_player() {
        let storage = Arc::new(DataStorage::new());
        storage.set_local_player_id(Some(ME as i64));
        storage.append_mob(MOB, 2000002);
        let hit = |dmg: i32| {
            let mut p = ParsedDamagePacket::new();
            p.set_actor_id(ME);
            p.set_target_id(MOB);
            p.set_skill_code(11_020_000);
            p.set_damage(dmg);
            storage.append_damage(p);
        };
        hit(1000);

        let mut sp = StreamProcessor::new(storage.clone(), Arc::new(SkillLookup::new()), Arc::new(NpcLookup::new()));
        // `23 36 <MOB varint> <coordinates>`, the coordinates containing 07 02 'A' 'b'.
        let mut body = vec![0x23, 0x36, 0x89, 0x27]; // 5001 = 0x1389 -> varint 89 27
        body.extend_from_slice(&[0x10, 0x42, 0x07, 0x02, b'A', b'b', 0x00, 0x00, 0x11, 0x43]);
        let total = body.len() + 1;
        let mut packet = vec![(total + 3) as u8];
        packet.extend_from_slice(&body);
        sp.consume_stream(&packet);
        hit(500);

        // The visible symptom: a named mob counts as a player hit by us, so it
        // leaves every PVE/boss view for the PvP one.
        assert!(!storage.get_pvp_target_ids().contains(&MOB), "mob was reclassified as a PvP target");
        assert!(storage.get_nickname(MOB).is_none(), "mob took a name from its own position bytes");
        assert_eq!(storage.get_combat_snapshot_light()[&MOB].total_damage, 1500);
    }
}

#[cfg(test)]
mod stagger_tests {
    use super::*;
    use crate::entity::dps_data::Stagger;

    fn hex(s: &str) -> Vec<u8> {
        (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
    }

    fn processor() -> (Arc<DataStorage>, StreamProcessor) {
        let storage = Arc::new(DataStorage::new());
        let sp = StreamProcessor::new(storage.clone(), Arc::new(SkillLookup::new()), Arc::new(NpcLookup::new()));
        (storage, sp)
    }

    /// A compressed bundle over 16 KB whose tail has not arrived yet is waited for, not skipped byte by byte
    /// (the login inventory, packets_20261011_183820). Any other packet that long still counts as misframed.
    #[test]
    fn big_bundle_fragment_waits_for_the_rest() {
        let (_, mut sp) = processor();
        // Length varint 3 bytes, total = value - 4 + 3 = 17000.
        let value: u32 = 17000 + 4 - 3;
        let head = |tail: [u8; 2]| vec![(value & 0x7F) as u8 | 0x80, ((value >> 7) & 0x7F) as u8 | 0x80, (value >> 14) as u8, tail[0], tail[1], 0x10, 0x20];
        assert_eq!(sp.consume_stream(&head([0xFF, 0xFF])), 0, "bundle fragment kept for the next segment");
        assert!(sp.consume_stream(&head([0x11, 0x56])) > 0, "plain packet that long is skipped");
    }

    /// Where the local player is (packets_20261019_101654, self 15198 = `de 76`): a teleport, then their cast on
    /// themselves; their cast on a mob (`a6 e7 02`) carries the mob's place, not theirs (Ludra, 12-12: casts on the boss
    /// read the arena's middle), and another player's cast or a cast before the self is known move nothing.
    #[test]
    fn own_position_from_teleport_and_casts() {
        let (storage, mut sp) = processor();
        let cast_self = hex("250238de76003428a8000102de765609e841b26838c8b48066483ba14644de570100");
        sp.consume_stream(&cast_self);
        assert_eq!(storage.player_position(), None);
        sp.consume_stream(&hex("1e2336000000000000db1b38c82c3e664800003b4402000000f019"));
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-188527.0, 235769.0, 748.0]));
        storage.set_local_player_id(Some(15198));
        sp.consume_stream(&cast_self);
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-188835.0, 236035.0, 795.0]));
        sp.consume_stream(&hex("280238de7600ec5fa9000202a6e7028291ebc1301938c88b60664800403f44de5701bec102"));
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-188835.0, 236035.0, 795.0]));
        sp.consume_stream(&hex("250238d375003428a8003002d3756732b93f403338c8492266487dd63944de570100"));
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-188835.0, 236035.0, 795.0]));
    }

    /// The effects you cause carry your x y z last (`2a 38`, packets_20261024_122715, self 391 = `87 03`): a self buff at
    /// 12:34:17.957 puts you where the zone load of 12:34:16 did; at 12:34:18.641 someone else (`f0 22`) buffs you,
    /// and that position is theirs. Before the self is known nothing moves.
    #[test]
    fn own_position_from_own_effects() {
        let (storage, mut sp) = processor();
        let own = hex("302a38870301119d07c0ea2101ffffffffffffffff8075d52abb03000087030100423482c6dc104b4600005345");
        sp.consume_stream(&own);
        assert_eq!(storage.player_position(), None);
        storage.set_local_player_id(Some(391));
        sp.consume_stream(&own);
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-16666.0, 12996.0, 3376.0]));
        assert!(storage.player_position_at().is_some());
        sp.consume_stream(&hex("342a38870301139e076fffd20a600900000000000048ce796da1010000f022058b19150100423485c6dc10554600a05345"));
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-16666.0, 12996.0, 3376.0]));
    }

    /// An effect record cut after its target (no sequence varint) is skipped; reading on from an invalid varint
    /// overflowed (a panic in debug builds) on packets_20261019_101654, _155400 and _20261024_122715.
    #[test]
    fn a_cut_effect_record_is_no_position() {
        let (storage, mut sp) = processor();
        storage.set_local_player_id(Some(391));
        sp.consume_stream(&hex("072a3805"));
        assert_eq!(storage.player_position(), None);
    }

    /// Your own position record `3c 37 <entity> 03 <x> <y> <z>` (packets_20261024_122715, 12:34:28.990, self 391); the
    /// same record of a mob (`da a7 02`, 12:34:26.853) is the mob's.
    #[test]
    fn own_position_from_position_record() {
        let (storage, mut sp) = processor();
        storage.set_local_player_id(Some(391));
        sp.consume_stream(&hex("273c37daa7020365926cc6043a6c4600005345141895c20000016e7b1b000337bc0aa001"));
        assert_eq!(storage.player_position(), None);
        sp.consume_stream(&hex("253c37870303342270c6ab0d6b4600005345beda9141000001e0bfaa008798b24257"));
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-15369.0, 15043.0, 3376.0]));
    }

    /// Ludra 12-12 (P8): player 9173 (`d5 47`) walks (`1a 37`) and casts on the boss 23701 (`95 b9 01`) standing in the
    /// arena's middle: the cast places the boss once it is known as one, never the caster.
    #[test]
    fn moves_and_casts_on_the_boss_make_tracks() {
        let (storage, mut sp) = processor();
        storage.set_local_player_id(Some(9173));
        sp.set_override_timestamp(Some(1_000));
        sp.consume_stream(&hex("181a37d547000077ad3cc36277a4c6009996479837"));
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-189.0, -21052.0, 77106.0]));
        let cast = hex("220238d54700dec5ba00320295b901be5d9342000000c0007c9fc600999647");
        sp.set_override_timestamp(Some(2_000));
        sp.consume_stream(&cast);
        let ids = HashSet::from([9173, 23701]);
        let tracks = storage.tracks_between(&ids, 0, 10_000);
        assert_eq!(tracks.len(), 1, "the boss is not known yet: {tracks:?}");
        assert_eq!((tracks[0].1[0].x, tracks[0].1[0].y, tracks[0].1[0].t), (-189, -21052, 1_000));
        storage.register_boss(23701);
        sp.set_override_timestamp(Some(3_000));
        sp.consume_stream(&cast);
        let boss = storage.tracks_between(&ids, 0, 10_000).into_iter().find(|t| t.0 == 23701).expect("boss track");
        assert_eq!((boss.1[0].x, boss.1[0].y, boss.1[0].t), (-2, -20414, 3_000));
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-189.0, -21052.0, 77106.0]), "the caster stays put");
    }

    /// The zone frame `21 36` puts you where the zone load does, x y z at body +16, 3 s before the teleport `23 36`
    /// says the same (packets_20261019_101654, 10:18:52.498 and 10:18:55.852).
    #[test]
    fn own_position_from_zone_frame() {
        let (storage, mut sp) = processor();
        sp.consume_stream(&hex("3421360300000056040000ac4511000000000059c34ec8cdad93470020774546b0ad420200000000000000000000000000"));
        assert_eq!(storage.player_position().map(|p| p.map(f32::round)), Some([-211725.0, 75612.0, 3954.0]));
    }

    /// Every cast of yours says where you aim: the f32 after the target, degrees, atan2 of (south, east)
    /// (packets_20261024_122715: 0° median error against the direction to the target). The dash (skill 11000101,
    /// 12:34:24.497) carries its direction ×100 where other casts carry x y z: a heading, not a position.
    #[test]
    fn own_heading_from_casts_and_the_dash_is_no_position() {
        let (storage, mut sp) = processor();
        storage.set_local_player_id(Some(391));
        sp.consume_stream(&hex("26023887030025d9a7008b028703dc758a4200d51e428a8eb74200000000904e01f403"));
        assert_eq!(storage.player_position(), None);
        assert_eq!(storage.player_heading().map(|(h, _)| h.round()), Some(69.0));
        storage.set_local_player_id(Some(15198));
        sp.consume_stream(&hex("280238de7600ec5fa9000202a6e7028291ebc1301938c88b60664800403f44de5701bec102"));
        assert_eq!(storage.player_heading().map(|(h, _)| h.round()), Some(-29.0));
    }

    /// The map the local player is on, in the zone frame `21 36` of each zone load (map id u32 at body +4): 1110 =
    /// Asmodian world (packets_20261019_101654, 10:17:28), 20 = Abyss (packets_20261019_155400, 15:54:11). No capture
    /// holds a `02 40 <map> 00 01` record, read before; a cut frame leaves the map.
    #[test]
    fn own_map_from_zone_load() {
        let (storage, mut sp) = processor();
        assert_eq!(storage.player_map(), None);
        sp.consume_stream(&hex(ZONE_1110));
        assert_eq!(storage.player_map(), Some(1110));
        sp.consume_stream(&hex(ZONE_ABYSS));
        assert_eq!(storage.player_map(), Some(20));
        sp.consume_stream(&hex("0a213601000000"));
        assert_eq!(storage.player_map(), Some(20));
        sp.consume_stream(&hex("0e2136010000006e7e619f"));
        assert_eq!(storage.player_map(), Some(20), "a short frame is no zone load");
    }

    const ZONE_1110: &str = "34213601000000560400008CFD0F0000000000DB1B38C82C3E664800003B448579DB4200000000000000000000000000000E0036B9AE3C53A1010000";
    const ZONE_ABYSS: &str = "3421360100000014000000188B680000000000EB48574754BA4FC7008A9F460000074300000000000000000000004F00000E00364AF57054A1010000";

    /// A mechanic object's spawn, before the 16-12 update (mask 2 bytes: Vakron's vines 2920367), after it (4 bytes: Normal
    /// Ludra's orb 2920752) and with a name (Rahu's bomb puddle 2920725, named for who dropped it).
    #[test]
    fn mechanic_objects_in_both_spawn_layouts() {
        let (storage, mut sp) = processor();
        sp.set_override_timestamp(Some(1_000));
        for spawn in [
            "BB0141369CA1011C0000AF8F2C000002009715C7009A98C600E358470000874300C00180D3FC0580D3FC05640000006400000000000000000000000000000000000000C0A80000C0A8000001000000000000000000000000000000000000000602110181969800FFFFFFFFFFFFFFFF8075D52ABB0300009CA1010104009715C7009A98C600E35847110284969800FFFFFFFFFFFFFFFF8075D52ABB0300009CA10101009715C7009A98C600E3584706CC6A0000003600000000",
            "BD014136D9A90E140000000030912C000002B4B905C5C837AEC600999647B19469431AA601F48CE05CF48CE05C640000006400000000000000000000000000000000000000640000008038010001000000000000000000000000000000000000001502110181969800FFFFFFFFFFFFFFFF8075D52ABB030000D9A90E0100B4B905C5C837AEC600999647110284969800FFFFFFFFFFFFFFFF8075D52ABB030000D9A90E01B4B905C5C837AEC600999647065D1E0200004B00000000",
            "C2014136D8D9031C0000000106416E676C757315912C000002E3038EC7020CCB47004A3047DCE674428A2B01C1A104C1A104640000006400000000000000000000000000000000000000640000006400000001000000000000000000000000000000000000000602110181969800FFFFFFFFFFFFFFFF8075D52ABB030000D8D9030104E3038EC7020CCB47004A3047110284969800FFFFFFFFFFFFFFFF8075D52ABB030000D8D90301E3038EC7020CCB47004A3047064F290200004B00000000",
        ] {
            sp.consume_stream(&hex(spawn));
        }
        let scene = storage.fight_scene(0, 0, 2_000).expect("objects");
        let got: Vec<[i32; 3]> = scene.objects.iter().map(|o| [o[2], o[3], o[4]]).collect();
        assert_eq!(got, [[2920367, -38295, -19533], [2920725, -72712, 103960], [2920752, -2140, -22300]]);
    }

    /// A hidden cube showing up (packets_20261011_183820, 18:42:25): `34 36 <entity f2ea03 = 62834> 04 00
    /// <env 1301199 u32> <x f32> <y f32>`, at the spot the game's cube table lists (Altgard -91095, -103566). Any other
    /// env object (a gather node) is no cube.
    /// `35 36 <entity> <kind> <reason> 00` says why an object goes: reason 01 = out of your sight (236 of 452 such
    /// objects in the captures come back later with the same entity, env and spot; 7 go at once, 285000+ units away,
    /// right after a teleport), reason 03 = gone for good (none of 154 comes back). The cube went with reason 01 at 18:42:28: it still
    /// stands, the guide keeps it. A zone load (`21 36`) forgets them all.
    #[test]
    fn hidden_cubes_spawn_and_go() {
        let (storage, mut sp) = processor();
        let spawn = "3D3436F2EA030400CFDA130064EBB1C7F446CAC700190F47000000000080CA41010106E01DD82BA101000000000000000000009574E4E4070000";
        let rounded = |s: &DataStorage| s.cubes().iter().map(|p| p.map(f32::round)).collect::<Vec<_>>();
        sp.consume_stream(&hex(&spawn.replace("CFDA1300", "60E31600"))); // env 1500000, Od
        assert!(storage.cubes().is_empty());
        sp.consume_stream(&hex(spawn));
        assert_eq!(rounded(&storage), vec![[-91095.0, -103566.0, 36633.0]]); // gather.json: z 36653
        sp.consume_stream(&hex("0C3536F2EA03010100"));
        assert_eq!(rounded(&storage), vec![[-91095.0, -103566.0, 36633.0]], "out of sight, still standing");
        sp.consume_stream(&hex("0C3536F2EA03040300"));
        assert!(storage.cubes().is_empty(), "gone for good");
        sp.consume_stream(&hex(spawn));
        sp.consume_stream(&hex(ZONE_1110));
        assert!(storage.cubes().is_empty());
    }

    /// Boss id `9E FF 02` = 49054 (three-byte varint).
    const BOSS: i32 = 49054;

    #[test]
    fn long_and_short_stagger_records() {
        let (storage, mut sp) = processor();
        // Long form: max 40, cur 30, state 02.
        sp.consume_stream(&hex("1405e09eff020301280000001e00000002"));
        assert_eq!(storage.get_stagger(BOSS), Some(Stagger { cur: 30, max: 40, broken: false }));
        // Short form: gauge broken.
        sp.consume_stream(&hex("0c05e09eff02000302"));
        assert_eq!(storage.get_stagger(BOSS), Some(Stagger { cur: 0, max: 40, broken: true }));
        // A mob without stagger data has none.
        assert_eq!(storage.get_stagger(BOSS + 1), None);
    }

    /// The real sequence from the 2026-10-11 log, packets in capture order:
    /// 40/40 st03 -> 40/40 st02 -> 30 -> 10 -> 3 -> break (x2) -> 40/40 st00.
    #[test]
    fn replays_the_real_log_sequence() {
        let (storage, mut sp) = processor();
        let steps: [(&str, Stagger); 8] = [
            ("1405e09eff020301280000002800000003", Stagger { cur: 40, max: 40, broken: false }),
            ("1405e09eff020301280000002800000002", Stagger { cur: 40, max: 40, broken: false }),
            ("1405e09eff020301280000001e00000002", Stagger { cur: 30, max: 40, broken: false }),
            ("1405e09eff020301280000000a00000002", Stagger { cur: 10, max: 40, broken: false }),
            ("1405e09eff020301280000000300000002", Stagger { cur: 3, max: 40, broken: false }),
            ("0c05e09eff02000302", Stagger { cur: 0, max: 40, broken: true }),
            ("0c05e09eff02000302", Stagger { cur: 0, max: 40, broken: true }),
            ("1405e09eff020301280000002800000000", Stagger { cur: 40, max: 40, broken: false }),
        ];
        for (packet, want) in steps {
            sp.consume_stream(&hex(packet));
            assert_eq!(storage.get_stagger(BOSS), Some(want), "after {packet}");
        }
    }

    #[test]
    fn single_byte_id_and_garbage() {
        let (storage, mut sp) = processor();
        // id 0x64 = 100 as a one-byte varint; length 0x12 = 15 bytes + 3.
        sp.consume_stream(&hex("1205e0640301280000001400000002"));
        assert_eq!(storage.get_stagger(100), Some(Stagger { cur: 20, max: 40, broken: false }));
        // cur > max is rejected.
        sp.consume_stream(&hex("1205e0650301280000002900000002"));
        assert_eq!(storage.get_stagger(101), None);
    }

    /// packets_20261124_022543, 02:26:29.883: the local player (2902, `d6 16`) killed in an instance by mob 11895 with
    /// skill 1218450. No `42 36` followed: the `04 8D` is the only death record. A second record of the same death
    /// (a flag 3 too) does not count it twice.
    #[test]
    fn a_players_death_comes_as_04_8d() {
        let (storage, mut sp) = processor();
        storage.set_local_player_id(Some(2902));
        sp.consume_stream(&hex("1f048dd61692971200f7dc01000000000000e6cd8d01000000000102"));
        assert_eq!(storage.get_deaths().iter().map(|d| d.actor_id).collect::<Vec<_>>(), vec![2902]);
        sp.consume_stream(&hex("0a4236d6160003"));
        assert_eq!(storage.get_deaths().len(), 1);
        // A mob's `04 8D` is left to its flag 3.
        sp.consume_stream(&hex("1f048df7dc0192971200d61600000000000000e6cd8d01000000000102"));
        assert!(!storage.is_entity_dead(11895));
    }

    /// Gerardo 13-12 (5.3): the same packet, the local player 2902 killed by MOB 11895. A death to a monster is not a
    /// PvP death: nothing reaches the PVP MOD.
    #[test]
    fn a_mob_killing_you_is_not_a_pvp_death() {
        let (storage, mut sp) = processor();
        storage.set_local_player_id(Some(2902));
        sp.consume_stream(&hex("1f048dd61692971200f7dc01000000000000e6cd8d01000000000102"));
        let got: Vec<(i32, Option<String>, bool)> = storage.take_pvp_kills().into_iter().map(|k| (k.victim_id, k.name, k.died)).collect();
        assert_eq!(got, vec![], "a PvE death counted as a PvP death");
    }

    /// packets_20261126_204704, 20:47:07.050: Abyss, player 12347 killed by player 9918 ("Kuiyo", the killer's name
    /// and legion follow) with skill 18060340. As 9918, or as the owner of summon 9918, that is a PvP kill, once; as
    /// anyone else it is not.
    #[test]
    fn a_player_you_kill_counts_for_pvp() {
        const KILL: &str = "2c048dbb6034941301be4d0009054b7569796f0c3230696e556e627566666564020000000000000101";
        let (storage, mut sp) = processor();
        storage.append_nickname_authoritative(12347, "Foe");
        storage.set_local_player_id(Some(9918));
        sp.consume_stream(&hex(KILL));
        sp.consume_stream(&hex(KILL));
        let kills = storage.take_pvp_kills();
        assert_eq!(kills.iter().map(|k| (k.victim_id, k.name.as_deref())).collect::<Vec<_>>(), vec![(12347, Some("Foe"))]);
        assert!(storage.take_pvp_kills().is_empty());

        let (storage, mut sp) = processor();
        storage.append_nickname_authoritative(12347, "Foe");
        storage.set_local_player_id(Some(500));
        sp.consume_stream(&hex(KILL));
        assert!(storage.take_pvp_kills().is_empty());
        storage.register_confirmed_summon_by_id(9918, 500);
        storage.append_nickname_authoritative(12348, "Foe2");
        sp.consume_stream(&hex("2c048dbc6034941301be4d0009054b7569796f0c3230696e556e627566666564020000000000000101"));
        assert_eq!(storage.take_pvp_kills().len(), 1);

        // As 12347: your death to a player, named after the killer from the record alone (the replay of this capture
        // never makes 9918 a known player).
        let (storage, mut sp) = processor();
        storage.set_local_player_id(Some(12347));
        sp.consume_stream(&hex(KILL));
        let got: Vec<(i32, Option<String>, bool)> = storage.take_pvp_kills().into_iter().map(|k| (k.victim_id, k.name, k.died)).collect();
        assert_eq!(got, vec![(12347, Some("Kuiyo".to_string()), true)]);
    }

    /// A known player's own `8D <id> 02 01 00 <hp>` record must not land in the
    /// mob HP store; a mob's still does.
    #[test]
    fn player_hp_records_stay_out_of_the_mob_store() {
        let (storage, sp) = processor();
        storage.set_local_player_id(Some(1000));
        let rec = |id: &str| hex(&format!("8d{id}020100e803000000000000"));
        sp.scan_for_entity_hp(&rec("e807")); // 1000 = varint e8 07
        sp.scan_for_entity_hp(&rec("8927")); // 5001 = varint 89 27
        assert_eq!(storage.get_mob_current_hp(1000), None);
        assert_eq!(storage.get_mob_current_hp(5001), Some(1000));
    }

    /// A 130-byte packet has a 2-byte length varint (84 01 = 132): its size is
    /// `value - 4 + 2`. Framed as `value - 3` its last byte was left over and
    /// misframed what followed, here the stagger record.
    #[test]
    fn two_byte_length_frames_the_next_packet() {
        let (storage, mut sp) = processor();
        let mut stream = vec![0x84, 0x01, 0x99, 0x99];
        stream.resize(130, 0x11);
        stream.extend(hex("1405e09eff020301280000001e00000002"));
        assert_eq!(sp.consume_stream(&stream), stream.len());
        assert_eq!(storage.get_stagger(BOSS), Some(Stagger { cur: 30, max: 40, broken: false }));
    }
}

#[cfg(test)]
mod self_record_tests {
    use super::*;

    fn processor() -> (Arc<DataStorage>, StreamProcessor) {
        let storage = Arc::new(DataStorage::new());
        let sp = StreamProcessor::new(storage.clone(), Arc::new(SkillLookup::new()), Arc::new(NpcLookup::new()));
        (storage, sp)
    }

    /// A whole packet: 1-byte length varint (value = total + 4 - 1) and the body.
    fn packet(body: &[u8]) -> Vec<u8> {
        let mut p = vec![(body.len() + 1 + 4 - 1) as u8];
        p.extend_from_slice(body);
        p
    }

    /// `33 36 df0e 5e81c128 37 07 Allalon ff081f00`: Allalon's self record, packets_20261019_015229 line 540.
    fn self_record(name: &str) -> Vec<u8> {
        let mut b = vec![0x33, 0x36, 0xdf, 0x0e, 0x5e, 0x81, 0xc1, 0x28, 0x37, name.len() as u8];
        b.extend_from_slice(name.as_bytes());
        b.extend_from_slice(&[0xff, 0x08, 0x1f, 0x00]);
        b
    }

    #[test]
    fn the_self_record_packet_names_you() {
        let (storage, mut sp) = processor();
        sp.consume_stream(&packet(&self_record("Allalon")));
        assert_eq!(storage.local_character_name().as_deref(), Some("Allalon"));
        assert_eq!(storage.local_player_id(), Some(0x5f + (0x0e << 7))); // varint df 0e = 1887
    }

    #[test]
    fn a_self_record_inside_another_packet_is_not_you() {
        let (storage, mut sp) = processor();
        let mut body = vec![0x11, 0x56, 0x00, 0x01];
        body.extend_from_slice(&self_record("TopBanana"));
        sp.consume_stream(&packet(&body));
        assert_eq!(storage.local_character_name(), None);
        assert_eq!(storage.local_player_id(), None);
    }

    fn hex(s: &str) -> Vec<u8> {
        (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
    }

    /// packets_20261011_183820: 18:48:11.259 Allalon's self record (10192 = `d0 4f`), 18:48:11.379 SIXPACC's player
    /// record (17768 = `e8 8a 01`), then 18:49:03.060, after a relog, Agniezska's self record on 5214 (`de 28`).
    const ALLALON: &str = "3336d04f5e81c1083707416c6c616c6f6eff081f00";
    const SIXPACC: &str = "4536e88a010320a00107075349585041434310000000";
    const AGNIEZSKA: &str = "3336de285f81e928370941676e69657a736b61ff080800";

    /// Ids are reissued with your own: in that log 5214 was a stranger ("Cama") before it was Agniezska. A name
    /// kept from the old zone labels whatever gets its id next, a former teammate's row in the next instance
    /// (history 10/24 02:14: "Luni" on 7413, a Sorcerer object, hours after Luni left).
    #[test]
    fn a_new_self_id_forgets_the_old_zone_s_ids() {
        let (storage, mut sp) = processor();
        sp.consume_stream(&packet(&hex(ALLALON)));
        sp.consume_stream(&packet(&hex(SIXPACC)));
        assert_eq!(storage.get_nickname(17768).as_deref(), Some("SIXPACC"));
        sp.consume_stream(&packet(&hex(AGNIEZSKA)));
        assert_eq!(storage.get_nickname(17768), None);
        assert!(!storage.is_known_player(17768));
        assert_eq!(storage.get_nickname(5214).as_deref(), Some("Agniezska"));
        assert!(storage.take_combat_reset_requested());
    }

    /// A teleport within the zone repeats your self record with the same id: everyone keeps their name (packets
    /// 20261019_155400, 15:55:08: Clutch fought on as 6866 without a new player record).
    #[test]
    fn the_same_self_id_keeps_the_zone_s_names() {
        let (storage, mut sp) = processor();
        sp.consume_stream(&packet(&hex(ALLALON)));
        sp.consume_stream(&packet(&hex(SIXPACC)));
        sp.consume_stream(&packet(&hex(ALLALON)));
        assert_eq!(storage.get_nickname(17768).as_deref(), Some("SIXPACC"));
    }

    /// packets_20261024_122715 (Fire Temple): 12:31:41 the NPC spawn of the last boss, Kromede's Desire, on 37850
    /// (`41 36 daa702 0c`), then Diff's hit on it (12:35:42.034) and Luni's (12:36:27.247).
    const KROMEDE_SPAWN: &str = "eb014136daa7020c2200d3192300000242f15ac6790c814600c0524500a0664300a40180a5b20780a5b207640000006400000000000000000000000000000000000000409c0000409c000001000000000000000000000000000000000000000603110181969800ffffffffffffffff8075d52abb030000daa702012842f15ac6790c814600c05245110284969800ffffffffffffffff8075d52abb030000daa7020142f15ac6790c814600c05245110391cf1201ffffffffffffffff8075d52abb030000daa7020142f15ac6790c814600c0524501003f0000000301b0040000b0040000f801000600";
    const DIFF_HIT: &str = "280438daa7022404f02286f71201670263b0686b01000000935de904043d3d3d3d0100a701190238b05f00d1e3ff008000b05f5ef05443da5f010014008ddaa702020100a8c07700000000000e0036b10a7b6da1010000";
    const LUNI_HIT: &str = "101d37b05f2703253016251625240438daa7021600d901a616e8002502800002e3d8a85a01000000ab68ec1c0100111d37d9012f030132fdbb3e522014008ddaa70202010082914f00000000000e003641bb7b6da1010000";

    /// An id the game hands to a new NPC is not still the summon it was: the meter kept 37850's owner link from an
    /// earlier zone, so the boss resolved to that stranger, Luni's hits became PvP damage and Diff's became heals
    /// (history 10/24 12:34: a 156 s "PVP" fight with only Luni and Agniezska, no Kromede record).
    #[test]
    fn an_npc_spawn_drops_the_id_s_old_owner() {
        let (storage, mut sp) = processor();
        storage.append_nickname_authoritative(9000, "Stranger");
        storage.register_confirmed_summon_by_id(37850, 9000);
        storage.append_nickname_authoritative(217, "Luni");
        storage.append_nickname_authoritative(4464, "Diff");
        storage.set_local_player_id(Some(217));
        sp.consume_stream(&hex(KROMEDE_SPAWN));
        sp.consume_stream(&hex(DIFF_HIT));
        sp.consume_stream(&hex(LUNI_HIT));
        assert!(!storage.get_pvp_target_ids().contains(&37850));
        let boss = &storage.get_combat_snapshot_light()[&37850];
        assert!(boss.actors.contains_key(&217) && boss.actors.contains_key(&4464), "{:?}", boss.actors.keys());
    }

    /// packets_20261212_220332 (Ludra) 22:54:29.604: Shaxs's (15029) Bittercold Wind, object 2920655 on 19692, kind 0x1F,
    /// its caster after `07 02 06`. It is his only while he is a player the meter knows: a boss's object names the boss.
    const WIND_SPAWN: &str = "a2014136ec99011f0000cf902c00400200803bc5005488c6009996472df6f542745701f6a801f6a801511500005115000000000000000000000000000004b3020064000000f04902000100000000000000a08601000000000070d50a00010101110181969800ffffffffffffffff8075d52abb030000ec9901010200803bc5005488c600999647070206b53a000002cd0014130000d000d50100002d00000000";

    #[test]
    fn a_skill_object_links_to_the_player_who_cast_it() {
        let (storage, mut sp) = processor();
        sp.consume_stream(&hex(WIND_SPAWN));
        assert_eq!(storage.get_summon_data().get(&19692), None, "a stranger is no owner");
        storage.append_nickname_authoritative(15029, "Shaxs");
        sp.consume_stream(&hex(WIND_SPAWN));
        assert_eq!(storage.get_summon_data().get(&19692), Some(&15029));
    }
}


#[cfg(test)]
mod battle_team_tests {
    use super::*;

    fn hex(s: &str) -> Vec<u8> {
        (0..s.trim().len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
    }

    fn hit(storage: &DataStorage, actor: i32, target: i32) {
        let mut p = ParsedDamagePacket::new();
        p.set_actor_id(actor);
        p.set_target_id(target);
        p.set_skill_code(11_020_000);
        p.set_damage(500);
        storage.append_damage(p);
    }

    /// A battlefield teammate's hit on another player is PvP damage, not a heal: packets_20261124_192028, where the
    /// whole side was booked as heals and the PvP meter showed only the local player. Blaine joins the side with a
    /// `0A 96` (19:24:17); the `00 92` naming the local player alone on the way out (19:27:53) ends it.
    #[test]
    fn a_battlefield_teammate_hitting_a_foe_is_pvp() {
        let storage = Arc::new(DataStorage::new());
        let mut sp = StreamProcessor::new(storage.clone(), Arc::new(SkillLookup::new()), Arc::new(NpcLookup::new()));
        let (me, blaine, foe, foe2, mob) = (9477, 4530, 7126, 7150, 900);
        storage.set_local_player_id(Some(me as i64));
        storage.append_nickname_authoritative(blaine, "Blaine");
        storage.append_nickname_authoritative(foe, "barabashka");
        storage.append_nickname_authoritative(foe2, "Teutates");
        for id in [me, blaine, foe, foe2] {
            hit(&storage, id, mob);
        }
        sp.consume_stream(&hex(include_str!("testdata/battle_team_0a96_20261124_192417.hex").trim()));
        hit(&storage, blaine, foe);
        assert!(storage.get_pvp_target_ids().contains(&foe));
        let combat = storage.get_combat_snapshot_light();
        assert_eq!(combat.get(&foe).and_then(|t| t.actors.get(&blaine)).map(|a| a.total_damage), Some(500));

        sp.consume_stream(&hex(include_str!("testdata/battle_group_0092_20261124_192753.hex").trim()));
        hit(&storage, blaine, foe2);
        assert!(!storage.get_pvp_target_ids().contains(&foe2));
    }

    /// Abyss force, packets_20261126_204704: the `02 96` on joining a force (20:57:42) holds its three groups, twelve
    /// names; Claudia's `22 96` (20:58:05) takes her out. The meter then shows that force and you, not the stranger
    /// who out-damaged them on the same boss.
    #[test]
    fn the_meter_shows_your_force() {
        use crate::combat::dps_calculator::DpsCalculator;
        use crate::combat::ping_tracker::PingTracker;
        let storage = Arc::new(DataStorage::new());
        let mut sp = StreamProcessor::new(storage.clone(), Arc::new(SkillLookup::new()), Arc::new(NpcLookup::new()));
        sp.consume_stream(&hex(include_str!("testdata/force_0296_20261126_205742.hex").trim()));
        let force = storage.battle_team_names();
        assert_eq!(force.len(), 12, "{force:?}");
        assert!(force.contains("Agniezska") && force.contains("Claudia") && force.contains("Igris丶"));

        sp.consume_stream(&hex("1722968A4003000000FF087E6007009733F84803"));
        assert!(!storage.battle_team_names().contains("Claudia"));

        let (me, altà, stranger, boss) = (7509, 8554, 2899, 900);
        storage.set_local_player_id(Some(me as i64));
        storage.set_local_character_name(Some("Agniezska".into()));
        for (id, name) in [(me, "Agniezska"), (altà, "Altà"), (stranger, "StStrange")] {
            storage.append_nickname_authoritative(id, name);
        }
        for (id, n) in [(me, 2), (altà, 1), (stranger, 5)] {
            for _ in 0..n {
                hit(&storage, id, boss);
            }
        }
        let mut calc = DpsCalculator::new(storage.clone(), Arc::new(SkillLookup::new()), Arc::new(NpcLookup::new()), Arc::new(PingTracker::new()));
        calc.set_target_selection_mode("allTargets");
        let dps = calc.get_dps();
        let mut rows: Vec<_> = dps.map.values().map(|d| (d.nickname.as_str(), d.damage_contribution.round() as i64)).collect();
        rows.sort();
        assert_eq!(rows, [("Agniezska", 67), ("Altà", 33)]);

        // The `2E 96` that ends a battlefield match (packets_20261213_203701, 20:49:34) ends the side: the stranger is
        // back, instead of the old force filtering the meter until the end of the session.
        sp.consume_stream(&hex("0F2E96C5C200008360650008"));
        assert!(storage.battle_team_names().is_empty());
        let mut calc = DpsCalculator::new(storage.clone(), Arc::new(SkillLookup::new()), Arc::new(NpcLookup::new()), Arc::new(PingTracker::new()));
        calc.set_target_selection_mode("allTargets");
        let names: Vec<_> = calc.get_dps().map.values().map(|d| d.nickname.clone()).collect();
        assert!(names.contains(&"StStrange".to_string()), "{names:?}");
    }

    /// A summon's owner block can follow a `01` instead of the `06` the parser used to require: Potato's Water Spirit
    /// (20489, packets_20261126_204704 20:48:52) stayed a bare `#20489` row of 10,672 damage.
    #[test]
    fn a_summon_links_to_its_owner_after_a_01() {
        let storage = Arc::new(DataStorage::new());
        let mut sp = StreamProcessor::new(storage.clone(), Arc::new(SkillLookup::new()), Arc::new(NpcLookup::new()));
        sp.consume_stream(&hex(include_str!("testdata/summon_4136_owner01_20261126_204852.hex").trim()));
        assert_eq!(storage.get_summon_data().get(&20489), Some(&6836));
    }

    /// packets_20261212_220332, 23:00:04: a ten-member party roster. Your own record (Arrotino, fourth) carries a
    /// world id in its tail that is not the one in its `dbid`, so the world-id anchor failed and the walk stopped
    /// there: the meter had a party of three, five, whatever sat in front of you.
    #[test]
    fn the_party_roster_survives_your_own_record() {
        let packet = hex(include_str!("testdata/party_roster_0297_20261212_230004.hex").trim());
        let at = packet.windows(2).position(|w| w == [0x02, 0x97]).unwrap() + 2;
        let (members, complete) = parse_party_roster_at(&packet, at).unwrap();
        let party: std::collections::HashMap<_, _> = members.into_iter().collect();
        assert!(complete);
        assert_eq!(party.len(), 10, "{:?}", party.keys().collect::<Vec<_>>());
        assert_eq!(party["Arrotino"].combat_power, 177_829);
        assert_eq!(party["Angs"].combat_power, 158_425);

        // 23:42:46: two of ten seats taken. The vacant seats after them end the roster, which is whole.
        let packet = hex(include_str!("testdata/party_roster_0297_vacant_20261212_234246.hex").trim());
        let at = packet.windows(2).position(|w| w == [0x02, 0x97]).unwrap() + 2;
        let (members, complete) = parse_party_roster_at(&packet, at).unwrap();
        assert_eq!(members.len(), 2);
        assert!(complete);
    }
}
