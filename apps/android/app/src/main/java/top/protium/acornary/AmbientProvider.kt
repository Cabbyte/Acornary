package top.protium.acornary

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import java.time.ZoneId

/** Signature-protected display projection. Tokens never cross this boundary. */
class AmbientProvider : ContentProvider() {
    override fun onCreate() = true
    override fun getType(uri: Uri) = "vnd.android.cursor.item/vnd.acornary.ambient"
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor {
        require(uri.path == "/snapshot")
        val app = requireNotNull(context).terminal
        val state = app.repository.state.value
        val prefs = app.preferences.state.value
        val timezone = state.session?.household?.timezone ?: ZoneId.systemDefault().id
        val content = ambientContent(state, prefs, SyncScheduler.isStale(app, state.snapshot?.synced_at))
        return MatrixCursor(arrayOf("title", "status", "lines", "timezone", "rotation", "wave", "extra")).apply {
            addRow(arrayOf(content.title, content.status, content.lines, timezone, prefs.rotation, if (prefs.enabled && prefs.wave) 1 else 0, content.extra))
            setNotificationUri(app.contentResolver, ambientUri)
        }
    }
    override fun insert(uri: Uri, values: ContentValues?): Uri = throw UnsupportedOperationException("Read only")
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException("Read only")
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException("Read only")
}
