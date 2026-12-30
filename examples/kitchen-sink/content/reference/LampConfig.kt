package com.example.lantern

import java.time.Duration

/**
 * Settings of one lamp, read by [LampStore].
 *
 * @property name Name in the app.
 */
@Serializable
data class LampConfig(
    val name: String,

    /** Pin that the lamp is connected to. */
    val pin: Int,

    @Help("Light level at the start, from 0 to 100.")
    val level: Int = 100,

    @SerialName("turn-on")
    val schedule: List<Moment> = emptyList(),

    /** What the lamp does when the network is gone. */
    val offline: Offline = Offline.KEEP,

    /** How long a change of the level takes. */
    val fade: Duration = Duration.ofMillis(300),

    /** What to do when somebody walks by. */
    val motion: Reaction? = null,

    @Deprecated("Use `schedule`.")
    val sunset: Boolean = false,
) {
    val isDimmed get() = level < 100
}

/** A time of the day. */
data class Moment(
    /** Such as `07:30`. */
    val at: String,
    val level: Int = 100,
)

enum class Offline { KEEP, OFF }

sealed interface Reaction {
    /** Turns the light up. */
    data class Brighten(val by: Int = 20) : Reaction

    /** Blinks a few times. */
    data class Blink(val times: Int) : Reaction
}
