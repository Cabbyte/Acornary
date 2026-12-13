package top.protium.acornary

import kotlinx.serialization.json.*
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** Never let a search or location change leave actions for a different, hidden object. */
internal fun TerminalState.visibleDetail(visible: List<StockItem>, browse: BrowseState): StockItem? =
    selected?.takeIf { item ->
        item.terminal || visible.any { it.id == item.id } ||
            (item.is_container && item.id == browse.location && browse.query.isBlank())
    }

internal fun StockItem.placePath(): String =
    if (location_ids.isEmpty()) name else "$location / $name"

internal fun StockItem.locationLabel(): String =
    if (location.isBlank() || (location_ids.isEmpty() && location == "未记录位置")) "未指定位置"
    else location

internal fun BrowseState.scopeText(items: List<StockItem>): String = listOfNotNull(
    location?.let { id -> items.find { it.id == id }?.placePath() ?: "所选位置" },
    listOf(null, "已开封", "未开封", "开封状态未记录").getOrNull(opening)
).joinToString(" · ")

internal fun StockItem.reminderTitle(): String = when {
    reminder.date == null -> "提醒日"
    reminder.date == expiry_date -> dateTitle()
    reminder.basis.any { it.contains("after_opening", ignoreCase = true) } -> "开封后期限"
    else -> "提醒日"
}

internal fun String.shortDate(timezone: String): String = runCatching {
    val date = LocalDate.parse(this)
    if (date.year == LocalDate.now(ZoneId.of(timezone)).year) date.format(DateTimeFormatter.ofPattern("MM/dd"))
    else date.toString()
}.getOrDefault(this)

internal fun String.displayUnit() = when (this) {
    "count" -> "份"
    "percent" -> "%"
    else -> this
}

// The terminal submits ESTIMATED input. Domain subtract omits accuracy if the starting value has none.
internal fun StockItem.consumptionBalance(after: String?): String {
    val current = remaining ?: return quantity()
    if (after == null) return quantity()
    val unit = current.unit.displayUnit()
    val before = when (accuracy) {
        "ESTIMATED" -> "约 ${current.value}"
        "MEASURED" -> "实测 ${current.value}"
        else -> return "${current.value} → $after $unit（精度未记录）"
    }
    val result = if (after == "0") "0 $unit（估计）" else "约 $after $unit"
    return "$before → $result"
}

internal fun StockItem.draftPrefix(scope: String) = "$scope|$id|${remaining?.unit}|"
internal fun StockItem.draft(scope: String, input: String) =
    if (input.isBlank()) "" else draftPrefix(scope) + "$revision|$input"

internal fun PendingOperation.description(items: List<StockItem>): String {
    val item = items.firstOrNull { it.id == itemId }
    val action = when (command) {
        "open_item" -> "开封"
        "consume_items" -> "整件用完"
        "consume_item_content" -> runCatching {
            val body = wire.parseToJsonElement(json).jsonObject
            val amount = body.getValue("amount").jsonObject
            val value = amount.getValue("value").jsonPrimitive.content
            val unit = amount.getValue("unit").jsonPrimitive.content.displayUnit()
            (if ("opened_at" in body) "开封并" else "") + "扣减 $value $unit"
        }.getOrDefault("扣减余量")
        else -> "更新记录"
    }
    return "${itemId.takeLast(6)} · $action · ${item?.name ?: "物品"}"
}

private fun historyValue(path: String, data: JsonElement?, timezone: String?, items: List<StockItem>): String {
    if (data == null || data == JsonNull) return "未记录"
    if (data is JsonObject && path == "contents.remaining") {
        val value = (data["value"] as? JsonPrimitive)?.contentOrNull ?: return "未记录"
        val unit = (data["unit"] as? JsonPrimitive)?.contentOrNull?.displayUnit().orEmpty()
        return "$value $unit".trim()
    }
    val raw = (data as? JsonPrimitive)?.contentOrNull ?: return "已记录"
    return when (path) {
        "lifecycle.opening.opened_at" -> friendlyDate(raw, timezone)
        "lifecycle.opening.state" -> when (raw) { "OPENED" -> "已开封"; "SEALED" -> "未开封"; else -> "未记录" }
        "lifecycle.state" -> when (raw) {
            "ACTIVE" -> "在库"; "CONSUMED" -> "已用完"; "DISPOSED" -> "已丢弃"
            "ARCHIVED" -> "已归档"; "LOST" -> "已丢失"; else -> "已变更"
        }
        "contents.accuracy" -> when (raw) { "ESTIMATED" -> "估计"; "MEASURED" -> "实测"; else -> "未记录" }
        "lifecycle.expiry.date_kind" -> dateKindTitle(raw)
        "parent_id" -> items.find { it.id == raw }?.placePath() ?: "位置尾号 ${raw.takeLast(6)}"
        "catalog_node_id" -> "商品尾号 ${raw.takeLast(6)}"
        else -> raw
    }
}

internal fun HistoryChange.summary(timezone: String?, items: List<StockItem>): String {
    val field = path.removePrefix("attributes.")
    val name = changeLabel(field) ?: return "其他资料已更新"
    return "$name  ${historyValue(field, before, timezone, items)} → ${historyValue(field, after, timezone, items)}"
}
