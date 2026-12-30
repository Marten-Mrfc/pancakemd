//! Instructions of a compiled pattern: the lowest 8 bits of a word are one of these, the other 24 its operand.
//! Places in the program are distances from the instruction that names them.

#[cfg(feature = "compile")]
pub const FAIL: u32 = 0;
pub const MATCH: u32 = 1;
/// Operand: number of bytes, which follow four to a word.
pub const TEXT: u32 = 2;
/// The same for text in either case. The bytes are lowercase.
pub const TEXT_ANY_CASE: u32 = 3;
/// Operand: set.
pub const ONE: u32 = 4;
/// Operand: distance.
pub const JUMP: u32 = 5;
/// Operand: distance to the other way, tried after this one fails.
pub const SPLIT: u32 = 6;
/// Operand: mask. Then the distance to go to when the next byte is not in the mask.
pub const WHEN: u32 = 7;
/// Operand: mask. Then the distance of the other way, which is the only one when the next byte is not in the mask.
pub const SPLIT_WHEN: u32 = 8;
/// Operand: set. Then a mask for the byte behind the run, the least and the most letters.
pub const RUN: u32 = 9;
/// The same, but the run never gives back what it took.
pub const RUN_ALL: u32 = 10;
/// The same, but as short as possible.
pub const RUN_SHORT: u32 = 11;
/// Operand: slot that gets the place in the text.
pub const SAVE: u32 = 12;
/// Operand: the number of a place in a line, see `place`.
pub const PLACE: u32 = 13;
/// Operand: distance to the end of the body. Then a mask of bytes with which the body surely matches, and one of bytes
/// with which it can.
pub const AHEAD: u32 = 14;
pub const NOT_AHEAD: u32 = 15;
/// The same with the least and the most letters in front of the body.
pub const BEHIND: u32 = 16;
pub const NOT_BEHIND: u32 = 17;
/// The end of the body of `BEHIND`: the place where the search began.
pub const BACK_AT_START: u32 = 18;
/// Operand: distance to the end of the body, which is tried in one way only.
pub const ATOMIC: u32 = 19;
/// Operand: slot of the start of the group, with its end in the next slot.
pub const REPEAT_GROUP: u32 = 20;
pub const REPEAT_GROUP_ANY_CASE: u32 = 21;
/// Operand: number of a text from the pattern that began the rule.
pub const OUTER: u32 = 22;
pub const OUTER_ANY_CASE: u32 = 30;
/// Operand: distance. Then the slot of the group's start, when the group calls itself: it gets its value back.
pub const CALL: u32 = 23;
pub const RETURN: u32 = 24;
/// Operand: slot of a counter that becomes zero.
pub const ZERO: u32 = 25;
/// Operand: slot of a counter. Then the least and the most rounds, and the distance to go to after the last one.
pub const ROUND: u32 = 26;
/// Operand: slot. Then the distance to go to when nothing was read since the place in that slot.
pub const NO_PROGRESS: u32 = 27;
/// The match starts here.
pub const KEEP: u32 = 28;
/// Operand: mask of the bytes that have a way. Then one distance for each of them.
pub const SWITCH: u32 = 29;

pub mod place {
    pub const LINE_START: u32 = 0;
    pub const LINE_END: u32 = 1;
    pub const TEXT_START: u32 = 2;
    pub const TEXT_END: u32 = 3;
    pub const LAST_LINE_END: u32 = 4;
    pub const SEARCH_START: u32 = 5;
    pub const EDGE: u32 = 6;
    pub const NO_EDGE: u32 = 7;
}

/// No upper limit, or a slot without a place.
pub const NO: u32 = u32::MAX;
