package top.protium.acornary

import java.time.LocalDate
import java.time.ZoneId
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.*
import org.junit.Test

class TerminalExperienceTest {
    private val household = Household("h", "测试家庭", "Asia/Shanghai")
    private val today = LocalDate.now(ZoneId.of(household.timezone))
    private val item = StockItem("item_11111111-1111-4111-8111-000000000001", "鲜奶", 1,
        location_ids = listOf("kitchen", "k1"), location = "厨房 / 下层", remaining = Amount("500", "mL"),
        expiry_kind = "USE_BY", expiry_date = today.toString(), reminder = Reminder(today.toString()))
    private val second = item.copy(id = item.id.dropLast(1) + "2", location_ids = listOf("pantry", "p1"), location = "储藏间 / 下层")
    private fun state(items: List<StockItem>) = TerminalState(
        loading = false, online = true, session = SessionContext(Account("a", "测试"), household),
        snapshot = StockSnapshot(household = household, synced_at = "2026-12-10T10:00:00Z", items = items)
    )

    @Test fun hiddenSelectionNeverBecomesAnActionableDetail() {
        val stock = state(listOf(item, second)).copy(selected = second)
        val all = BrowseState(filter = InventoryFilter.ALL)
        for (filter in listOf(all.copy(query = "咖啡"), all.copy(location = "k1"))) {
            assertNull(stock.visibleDetail(visibleInventory(stock, filter), filter))
        }
        assertEquals(second, stock.visibleDetail(visibleInventory(stock, all), all))
        val place = item.copy(name = "下层", location = "厨房", location_ids = listOf("kitchen"))
        assertEquals("厨房 / 下层", place.placePath())
    }

    @Test fun cameraNeverChoosesBetweenTwoItems() {
        val first = ItemLink.encode(item.id)
        assertEquals(LabelMatch.Item(item.id), chooseLabel(listOf("not a tag", first, first)))
        val ambiguous = chooseLabel(listOf(first, ItemLink.encode(second.id), "acornary:print-test:fixture"))
        assertEquals(LabelMatch.MultipleItems, ambiguous)
        assertTrue(ambiguous.stopsScan)
    }

    @Test fun unrelatedFramesDoNotStopTheCameraBeforeAValidLabel() {
        val first = ItemLink.encode(item.id)
        val skipped = listOf(emptyList(), listOf("other QR"), listOf("$first?command=consume"))
        for (frame in skipped) assertFalse(chooseLabel(frame).stopsScan)
        val frames = skipped + listOf(listOf(first), listOf(ItemLink.encode(second.id)))
        assertEquals(LabelMatch.Item(item.id), frames.map(::chooseLabel).first { it.stopsScan })
    }

    @Test fun printTestWinsOverUnrelatedCodesButNeverOverAnItem() {
        val test = "acornary:print-test:fixture"
        for (frame in listOf(listOf(test), listOf(test, "other QR"), listOf("other QR", test))) {
            val match = chooseLabel(frame)
            assertEquals(LabelMatch.PrintTest, match)
            assertTrue(match.stopsScan)
            assertEquals(LabelMatch.Item(item.id), chooseLabel(frame + ItemLink.encode(item.id)))
        }
    }

    @Test fun paperCheckTakesPrecedenceOverPreviewSelection() {
        val pages = listOf(BatchLabel(item, "1", "DONE"), BatchLabel(second, "2", "UNCERTAIN"),
            BatchLabel(item.copy(id = "third"), "3"))
        val review = BatchReview("a:h", LabelSize.SMALL, 2, pages, setOf("third"))
        assertEquals(second, review.preview(item.id)!!.item)
        assertEquals(second, review.copy(selected = emptySet()).preview(null)!!.item)
    }

    @Test fun standbyNeverPromisesThereAreNoRemindersBasedOnOldData() {
        val stock = state(emptyList())
        for (status in listOf(ambientContent(stock, TerminalPrefs(), true),
            ambientContent(stock.copy(online = false), TerminalPrefs(), false))) {
            assertTrue(status.status.contains("上次同步"))
            assertEquals("", status.lines)
        }
        assertTrue(ambientContent(stock, TerminalPrefs(), false).lines.contains("暂无"))
    }

    @Test fun staleRemindersShowTheSyncStatusOnce() {
        val cached = state(listOf(item)).copy(online = false)
        val details = ambientContent(cached, TerminalPrefs(), false)
        assertEquals(household.name, details.title)
        assertTrue(details.status.startsWith("离线 · 上次同步"))
        assertTrue(details.lines.contains("使用期限 · 000001"))
        val counts = ambientContent(cached, TerminalPrefs(ambientMode = "counts"), false)
        assertEquals(listOf("今天 1 件", "已过提醒日 0 件", "未来 7 天 0 件"), counts.lines.lines())
    }

    @Test fun consumptionErrorsGiveOnlyTheRelevantBound() {
        fun issue(input: String, unit: String = "mL") =
            runCatching { validateAmount(input, Amount("500", unit)) }.exceptionOrNull()?.message
        assertEquals("最多 500 mL", issue("501"))
        assertEquals("最多 500 份", issue("500.1", "count"))
        assertEquals("请输入大于 0 的数", issue("0"))
        assertEquals("请输入大于 0 的数", issue("-1"))
        assertEquals("请输入整数或小数", issue("1e1"))
        assertNull(issue("500"))
    }

    @Test fun defaultPrintRowsStayQuietAndConfirmationKindRemainsExplicit() {
        val label = BatchLabel(item, "fixture")
        assertNull(label.statusText())
        assertEquals("本机已打", label.copy(alreadyPrinted = true).statusText())
        assertEquals("打印机已确认", label.copy(status = "DONE").statusText())
        assertEquals("已核对出纸", label.copy(status = "CONFIRMED").statusText())
        assertEquals("待核对出纸", label.copy(status = "UNCERTAIN").statusText())
    }

    @Test fun onlyMissingLocationsUseTheFallback() {
        assertEquals("未指定位置", item.copy(location_ids = emptyList(), location = "未记录位置").locationLabel())
        assertEquals("厨房 / 下层", item.locationLabel())
        assertEquals("未记录位置", item.copy(location = "未记录位置").locationLabel())
    }

    @Test fun pausedAndPrivateScreensDoNotIncludeItemDetails() {
        val stock = state(listOf(item, second))
        for (prefs in listOf(TerminalPrefs(enabled = false), TerminalPrefs(ambientMode = "clock"),
            TerminalPrefs(ambientMode = "counts"), TerminalPrefs(ambientMode = "invalid"), TerminalPrefs(loaded = false))) {
            val content = ambientContent(stock, prefs, false)
            assertNotEquals(household.name, content.title)
            assertFalse(content.lines.contains("鲜奶") || content.lines.contains("下层"))
            assertEquals(0, content.extra)
        }
    }

    @Test fun earlierRemindersDoNotDisplaceToday() {
        val old = (1..6).map { n ->
            val date = today.minusDays(n.toLong()).toString()
            item.copy(id = "old$n", reminder = Reminder(date), expiry_date = date)
        }
        val reminders = upcoming(old + item, household.timezone)
        assertTrue(item in reminders.take(4))
        assertTrue(old.last() in reminders.take(4))
        assertEquals(7, reminders.distinct().size)
        assertEquals(3, ambientContent(state(old + item), TerminalPrefs(), false).extra)
    }

    @Test fun consumptionShowsAccuracyOfBothSidesAndPreservesUnknownAccuracy() {
        val estimated = item.copy(accuracy = "ESTIMATED")
        assertEquals("约 500 mL", estimated.consumptionBalance(null))
        assertEquals("约 500 → 约 450 mL", estimated.consumptionBalance("450"))
        assertEquals("实测 500 → 约 450 mL", item.copy(accuracy = "MEASURED").consumptionBalance("450"))
        assertEquals("500 → 450 mL（精度未记录）", item.consumptionBalance("450"))
        assertEquals("约 500 → 0 mL（估计）", estimated.consumptionBalance("0"))
        assertEquals("余量未记录", item.copy(remaining = null).consumptionBalance(null))
    }

    @Test fun draftDoesNotCarryAcrossFamiliesUnitsOrItems() {
        val draft = item.draft("a:h", "25")
        assertTrue(draft.startsWith(item.draftPrefix("a:h")))
        assertFalse(draft.startsWith(second.draftPrefix("a:h")))
        assertFalse(draft.startsWith(item.draftPrefix("a:h2")))
        assertFalse(draft.startsWith(item.copy(remaining = Amount("2", "L")).draftPrefix("a:h")))
    }

    @Test fun pendingActionLeadsWithIdentityAndLocalizedQuantity() {
        val operation = PendingOperation("1", "a:h", item.id, "consume_item_content",
            """{"amount":{"value":"1","unit":"count"}}""", 0)
        assertEquals("000001 · 扣减 1 份 · 鲜奶", operation.description(listOf(item)))
    }

    @Test fun eventChangesUseReadableLabelsAndUnits() {
        val before = wire.parseToJsonElement("""{"value":"500","unit":"mL"}""")
        val after = wire.parseToJsonElement("""{"value":"450","unit":"mL"}""")
        val change = HistoryChange("attributes.contents.remaining", before, after)
        assertEquals("剩余量  500 mL → 450 mL", change.summary("UTC", emptyList()))
        val opening = HistoryChange("attributes.lifecycle.opening.state", JsonPrimitive("SEALED"), JsonPrimitive("OPENED"))
        assertEquals("开封状态  未开封 → 已开封", opening.summary("UTC", emptyList()))
    }
}
