package top.protium.acornary

import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class InventoryBrowseTest {
 private val id="item_11111111-1111-4111-8111-000000000001"
 private val item=StockItem(id,"牛奶",1,specification="500 mL",expiry_date="2026-12-01",label_updated_at="2026-10-25T07:00:00Z")
 @Test fun receiptsPreserveBatchOrderAndNeverSelectUnrelatedStock() {
  val second=item.copy(id="b",expiry_kind="ESTIMATED")
  val batch=IntakeBatch("op1","2026-12-12",listOf("b","old",id,"b","bin","missing"))
  val household=Household("h","Home","Asia/Shanghai")
  val stock=StockSnapshot(household=household,synced_at="today",items=listOf(item,item.copy(id="old",terminal=true),second,item.copy(id="bin",is_container=true),item.copy(id="unrelated")),intake_batches=listOf(batch))
  assertEquals(listOf(second,item),stock.printableBatches().single().second)
  assertEquals("计划吃完 12/01 · b",second.labelHint())
  assertEquals(emptyList<IntakeBatch>(),wire.decodeFromString<StockSnapshot>("""{"household":{"id":"h","name":"Home","timezone":"Asia/Shanghai"},"synced_at":"today","items":[]}""").intake_batches)
 }
 @Test fun previewIsBoundToTheOnlySelectedItemRegardlessOfLastTap() {
  val pages=listOf(BatchLabel(item,"a"),BatchLabel(item.copy(id="b"),"b"))
  val review=BatchReview("fixture",LabelSize.SMALL,2,pages,setOf(id))
  assertEquals(pages.first(),review.preview("b"))
  assertEquals(pages.last(),review.copy(selected=emptySet()).preview("b"))
  assertEquals(pages.last(),review.copy(selected=setOf(id,"b")).preview("b"))
 }
 @Test fun recentUsesSevenHouseholdCalendarDaysAndStableTies() {
  val now=Instant.parse("2026-10-31T07:30:00Z")
  val inside=item.copy(label_updated_at="2026-10-25T07:00:00Z")
  val before=item.copy(id="old",label_updated_at="2026-10-25T06:59:59Z")
  val future=item.copy(id="future",label_updated_at="2026-10-31T07:31:00Z")
  val items=recentItems(listOf(before,inside,future,item.copy(id="container",is_container=true),item.copy(id="ended",terminal=true)),"America/Los_Angeles",7,now)
  assertEquals(listOf(id),items.map {it.id})
  assertTrue(recentItems(listOf(item.copy(label_updated_at=null)),"Asia/Shanghai",7,now).isEmpty())
 }
 @Test fun todayStartsAtHouseholdMidnightRatherThanDeviceMidnight() {
  val now=Instant.parse("2026-10-31T00:30:00Z")
  val candidate=item.copy(label_updated_at="2026-10-30T22:00:00Z")
  assertEquals(1,recentItems(listOf(candidate),"Asia/Shanghai",1,now).size)
  assertTrue(recentItems(listOf(candidate),"UTC",1,now).isEmpty())
 }
 @Test fun fingerprintTracksVisibleContentPaperAndIdentityButNotRevisionQuantityOrMovement() {
  val a=printFingerprint(item,LabelSize.SMALL)
  assertEquals(a,printFingerprint(item.copy(revision=9,location="冰箱",remaining=Amount("50","mL"),opened_at="2026-10-31T00:00:00Z"),LabelSize.SMALL))
  assertNotEquals(a,printFingerprint(item.copy(name="新名称"),LabelSize.SMALL))
  assertNotEquals(a,printFingerprint(item,LabelSize.LARGE))
  assertNotEquals(a,printFingerprint(item.copy(specification="250 mL"),LabelSize.SMALL))
 }
 @Test fun invisibleDateKindIsNotAReprintCandidate() {
  val unknown=item.copy(expiry_date=null)
  assertEquals(printFingerprint(unknown,LabelSize.SMALL),printFingerprint(unknown.copy(expiry_kind="BEST_BEFORE"),LabelSize.SMALL))
 }
}
