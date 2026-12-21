package tv.soraka.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Free, zero-API-key background worker that polls soraka.tv's live notification feed
 * even when the app is closed, obeys user quiet hours & daily caps, prevents duplicates,
 * and opens the exact episode/chapter via soraka:// deep links when tapped.
 */
class SorakaNotificationWorker(
    context: Context,
    params: WorkerParameters
) : Worker(context, params) {

    override fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences("soraka_prefs", Context.MODE_PRIVATE)

        // Check Android 13+ notification permission
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                applicationContext,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return Result.success()
        }

        // Load user notification preferences synced from WebView JS bridge
        val rawPrefs = prefs.getString("smart_notif_prefs_json", null)
        val notifPrefs = rawPrefs?.let { runCatching { JSONObject(it) }.getOrNull() }
        val enabled = notifPrefs?.optBoolean("enabled", true) ?: true
        if (!enabled) return Result.success()

        val maxPerDay = (notifPrefs?.optInt("maxPerDay", 3) ?: 3).coerceIn(1, 5)
        val quietStart = (notifPrefs?.optInt("quietStartHour", 23) ?: 23).coerceIn(0, 23)
        val quietEnd = (notifPrefs?.optInt("quietEndHour", 8) ?: 8).coerceIn(0, 23)
        val currentHour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        if (isWithinQuietHours(currentHour, quietStart, quietEnd)) {
            return Result.success()
        }

        val todayKey = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        val savedDay = prefs.getString("notif_sent_day", "")
        val sentToday = if (savedDay == todayKey) prefs.getInt("notif_sent_count", 0) else 0
        if (sentToday >= maxPerDay) {
            return Result.success()
        }

        val baseUrl = prefs.getString("custom_live_url", "")?.trim().orEmpty()
            .ifBlank { BuildConfig.SORAKA_LIVE_URL }
            .trimEnd('/')

        val feedJson = fetchJson("$baseUrl/api/notifications/feed")
            ?: fetchJson("${BuildConfig.SORAKA_FALLBACK_URL.trimEnd('/')}/api/notifications/feed")
            ?: return Result.retry()

        val broadcasts = feedJson.optJSONArray("broadcasts") ?: return Result.success()
        if (broadcasts.length() == 0) return Result.success()

        val deliveredRaw = prefs.getString("notif_delivered_ids", "[]") ?: "[]"
        val deliveredArr = runCatching { JSONArray(deliveredRaw) }.getOrElse { JSONArray() }
        val deliveredSet = HashSet<String>()
        for (i in 0 until deliveredArr.length()) {
            deliveredSet.add(deliveredArr.optString(i))
        }

        val categoriesObj = notifPrefs?.optJSONObject("categories")

        for (i in 0 until broadcasts.length()) {
            val item = broadcasts.optJSONObject(i) ?: continue
            val id = item.optString("id").trim()
            val title = item.optString("title").trim()
            val body = item.optString("body").trim()
            val category = item.optString("category", "broadcast").trim()
            if (id.isEmpty() || title.isEmpty() || body.isEmpty()) continue
            if (deliveredSet.contains(id)) continue
            if (categoriesObj != null && categoriesObj.has(category) && !categoriesObj.optBoolean(category, true)) {
                continue
            }

            val deepLink = item.optString("deepLink", "/").trim().ifBlank { "/" }
            showNotification(id, title, body, category, deepLink, baseUrl)

            val updatedDelivered = JSONArray()
            updatedDelivered.put(id)
            for (existing in deliveredSet.take(120)) {
                updatedDelivered.put(existing)
            }
            prefs.edit()
                .putString("notif_sent_day", todayKey)
                .putInt("notif_sent_count", sentToday + 1)
                .putString("notif_delivered_ids", updatedDelivered.toString())
                .apply()
            break
        }

        return Result.success()
    }

    private fun showNotification(
        id: String,
        title: String,
        body: String,
        category: String,
        deepLink: String,
        baseUrl: String
    ) {
        ensureChannels(applicationContext)
        val channelId = when (category) {
            "live_release" -> CHANNEL_LIVE_RELEASES
            "continue_watching" -> CHANNEL_CONTINUE_WATCHING
            "trending_pick" -> CHANNEL_TRENDING
            else -> CHANNEL_BROADCASTS
        }

        val fullUrl = if (deepLink.startsWith("http")) deepLink else "$baseUrl$deepLink"
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(fullUrl), applicationContext, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            applicationContext,
            id.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(applicationContext, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        runCatching {
            NotificationManagerCompat.from(applicationContext).notify(id.hashCode(), notification)
        }
    }

    private fun isWithinQuietHours(hour: Int, start: Int, end: Int): Boolean {
        if (start == end) return false
        return if (start < end) hour in start until end else hour >= start || hour < end
    }

    private fun fetchJson(targetUrl: String): JSONObject? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 5000
                readTimeout = 7000
                requestMethod = "GET"
            }
            if (conn.responseCode in 200..299) {
                val text = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                JSONObject(text)
            } else {
                null
            }
        } catch (_: Exception) {
            null
        } finally {
            runCatching { conn?.disconnect() }
        }
    }

    companion object {
        const val WORK_NAME = "soraka_smart_notification_sync"
        const val CHANNEL_LIVE_RELEASES = "soraka_live_releases"
        const val CHANNEL_CONTINUE_WATCHING = "soraka_continue_watching"
        const val CHANNEL_TRENDING = "soraka_trending_picks"
        const val CHANNEL_BROADCASTS = "soraka_broadcasts"

        fun ensureChannels(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val channels = listOf(
                NotificationChannel(CHANNEL_LIVE_RELEASES, "Live Releases", NotificationManager.IMPORTANCE_HIGH).apply {
                    description = "New anime episodes & fresh manga/manhwa chapters"
                },
                NotificationChannel(CHANNEL_CONTINUE_WATCHING, "Continue Watching", NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = "Helpful reminders for episodes & chapters in progress"
                },
                NotificationChannel(CHANNEL_TRENDING, "Trending Picks", NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = "Top trending releases people are talking about today"
                },
                NotificationChannel(CHANNEL_BROADCASTS, "Live Updates & Events", NotificationManager.IMPORTANCE_HIGH).apply {
                    description = "Platform announcements and special events from soraka.tv"
                }
            )
            channels.forEach { manager.createNotificationChannel(it) }
        }
    }
}
