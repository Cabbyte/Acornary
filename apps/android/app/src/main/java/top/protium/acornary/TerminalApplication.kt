package top.protium.acornary

import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.room.Room
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*

val ambientUri: Uri = Uri.parse("content://top.protium.acornary.ambient/snapshot")
class TerminalApplication : Application() {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    lateinit var repository: TerminalRepository
    lateinit var preferences: TerminalPreferences
    lateinit var printJournal: PrintJournal
    val printer by lazy { PrinterController(this, scope) }
    lateinit var ready: Deferred<Unit>
    override fun onCreate() {
        super.onCreate()
        val database = Room.databaseBuilder(this, TerminalDatabase::class.java, "terminal.db").addMigrations(TerminalDatabase.MIGRATION_1_2).build()
        preferences = TerminalPreferences(this, scope)
        repository = TerminalRepository(this, database.dao(), TerminalAuth(this)) { operation ->
            if (operation.command in setOf("consume_item_content", "consume_items")) {
                // A preference write must never turn an acknowledged inventory command into a retry.
                runCatching {
                    preferences.update { old ->
                        if (old.draft.startsWith("${operation.scope}|${operation.itemId}|")) old.copy(draft = "") else old
                    }
                }
            }
        }
        printJournal = PrintJournal(database.dao(), repository, printer, scope)
        ready = scope.async { repository.initialize() }
        scope.launch { ready.await(); printJournal.scopeChanged(repository.state.value.session?.scope) }
        scope.launch { ready.await(); repository.state.map { it.session?.scope }.distinctUntilChanged().drop(1).collect { printer.scopeChanged(); printJournal.scopeChanged(it) } }
        scope.launch {
            ready.await()
            combine(repository.state, preferences.state) { state, prefs -> state to prefs }.collect {
                contentResolver.notifyChange(ambientUri, null)
            }
        }
        scope.launch {
            ready.await()
            combine(repository.state.map { it.session != null }.distinctUntilChanged(), preferences.state.map { it.enabled }.distinctUntilChanged()) { signedIn, enabled -> signedIn && enabled }
                .distinctUntilChanged().collect { SyncScheduler.schedule(this@TerminalApplication, it) }
        }
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) { scope.launch { ready.await(); delay(1000); repository.refresh() } }
            override fun onLost(network: Network) { scope.launch { repository.refresh() } }
        })
    }
}
val Context.terminal get() = applicationContext as TerminalApplication

class TerminalViewModel(application: Application) : AndroidViewModel(application) {
    val app = application as TerminalApplication
    val repo get() = app.repository
    val state = repo.state
    val prefs = app.preferences.state
    val printer get() = app.printer
    val printJournal get() = app.printJournal
    val page = MutableStateFlow(0)
    val fromAmbient = MutableStateFlow(false)
    val browse = MutableStateFlow(BrowseState())
    val settingsPage = MutableStateFlow("root")
    init { viewModelScope.launch { state.map { it.session?.scope }.distinctUntilChanged().drop(1).collect { browse.value = BrowseState(); page.value = 0 } } }
    val lastInteraction = MutableStateFlow(android.os.SystemClock.elapsedRealtime())
    fun interact() { lastInteraction.value = android.os.SystemClock.elapsedRealtime() }
    fun refresh() = viewModelScope.launch {
        app.ready.await()
        if (repo.refresh()) repo.state.value.pending.firstOrNull()?.let { repo.resolve(it, false) }
    }
    fun select(id: String) = viewModelScope.launch { repo.select(id) }
    fun history() = viewModelScope.launch { repo.history() }
    fun command(name: String, item: StockItem, amount: String? = null, openNow: Boolean = false) = viewModelScope.launch {
        try { repo.command(name, item, amount, openNow=openNow) } catch (error: IllegalArgumentException) { repo.message(error.message ?: "请核对输入。") }
    }
    fun resolve(operation: PendingOperation, retry: Boolean) = viewModelScope.launch { repo.resolve(operation, retry) }
    fun preferences(transform: (TerminalPrefs) -> TerminalPrefs) = viewModelScope.launch { app.preferences.update(transform) }
    fun logout() = viewModelScope.launch { repo.logout() }
    fun callback(intent: Intent) = viewModelScope.launch {
        app.ready.await()
        if (intent.getBooleanExtra("from_ambient", false)) {
            fromAmbient.value = true
            intent.removeExtra("from_ambient")
        }
        when (intent.action) {
            "top.protium.acornary.AUTH_COMPLETE" -> try { repo.auth.complete(intent); repo.refresh() } catch (_: Exception) { repo.logout(false); repo.message("登录未完成，请重新登录。") }
            "top.protium.acornary.AUTH_CANCELLED" -> { repo.auth.clear(); repo.message("已取消登录。") }
        }
    }
}
