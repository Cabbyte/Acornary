package top.protium.acornary

import java.time.LocalDate
import java.time.ZoneId

internal data class AmbientContent(val status: String, val lines: String = "", val title: String = "松仓", val extra: Int = 0)

internal fun ambientContent(state: TerminalState, prefs: TerminalPrefs, stale: Boolean): AmbientContent {
    if (!prefs.enabled) return AmbientContent("终端模式已暂停")
    if (!prefs.loaded || prefs.ambientMode !in setOf("details", "counts")) return AmbientContent("")
    if (state.loading) return AmbientContent("正在读取库存")
    if (state.authExpired) return AmbientContent("请重新登录")
    val home = state.session?.household ?: return AmbientContent("请登录")
    val snapshot = state.snapshot?.takeIf { it.household.id == home.id } ?: return AmbientContent("等待首次同步")
    val zone = runCatching { ZoneId.of(home.timezone) }.getOrNull() ?: return AmbientContent("家庭时区待核对")
    val items = upcoming(snapshot.items, home.timezone)
    val synced = friendlyDate(snapshot.synced_at, home.timezone)
    val status = when {
        !state.online -> "离线 · 上次同步 $synced"
        stale -> "待更新 · 上次同步 $synced"
        else -> "已同步 $synced"
    }
    val countsOnly = prefs.ambientMode == "counts"
    val title = if (countsOnly) "松仓" else home.name
    if (items.isEmpty()) return AmbientContent(status,
        if (stale || !state.online) "" else "未来 7 天暂无提醒", title)
    val today = LocalDate.now(zone).toString()
    if (countsOnly) {
        val due = items.count { it.reminder.date == today }
        val past = items.count { it.reminder.date!! < today }
        return AmbientContent(status,
            "今天 $due 件\n已过提醒日 $past 件\n未来 7 天 ${items.size - past - due} 件", title)
    }
    fun String.singleLine() = replace(Regex("[\\t\\r\\n]+"), " ").trim()
    val lines = items.take(4).joinToString("\n") { item ->
        val date = item.reminder.date!!
        val whenText = if (date == today) "今天" else date.shortDate(home.timezone)
        "${item.name.singleLine()}\t$whenText · ${item.reminderTitle()} · ${item.suffix()} · ${item.locationLabel().singleLine()}"
    }
    return AmbientContent(status, lines, title, (items.size - 4).coerceAtLeast(0))
}
