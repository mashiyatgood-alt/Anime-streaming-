package tv.soraka.app

import android.content.Context
import android.net.Uri
import android.util.LruCache
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.util.zip.GZIPInputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.net.URLDecoder
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.min

/**
 * Embedded localhost HTTP/1.1 server running inside soraka.tv.apk.
 * Serves the bundled soraka.tv web app from assets/webapp/ on http://localhost:<port>
 * (so Firebase Auth, IndexedDB, Service Workers, and PWA storage operate in a Secure Context)
 * and implements native Android API handlers directly against AniList, Kitsu, Sanka,
 * MangaDex, Komiku, and Anime-Indo so the APK works seamlessly even when preview servers return 503.
 */
class SorakaLocalServer(
    private val context: Context,
    preferredPort: Int = 47821
) {
    private val running = AtomicBoolean(false)
    private val acceptExecutor = Executors.newSingleThreadExecutor()
    private val workerPool = Executors.newCachedThreadPool()
    private var serverSocket: ServerSocket? = null

    var port: Int = preferredPort
        private set

    val baseUrl: String
        get() = "http://localhost:$port"

    private val prefs by lazy {
        context.getSharedPreferences("soraka_local_api", Context.MODE_PRIVATE)
    }

    private data class CacheEntry<T>(val expiresAtMs: Long, val value: T)
    private data class ImageBytes(val contentType: String, val bytes: ByteArray)

    private var homeFeedCache: CacheEntry<String>? = null
    private var mangaFeedCache: CacheEntry<String>? = null
    private var scheduleCache: CacheEntry<String>? = null
    private var newsPulseCache: CacheEntry<String>? = null
    private val sankaDetailCache = ConcurrentHashMap<String, CacheEntry<String>>()
    private val streamCache = ConcurrentHashMap<String, CacheEntry<String>>()
    private val imageCache = LruCache<String, ImageBytes>(120)

    @Volatile private var aniListCooldownUntilMs: Long = 0L
    private val sankaBase = "https://www.sankavollerei.web.id"
    private val adultKeywordRegex = Regex(
        """\b(hentai|erotica|pornographic|pornhwa|nsfw|r18|r-18|18\+|adult anime|adult manga|adult manhwa|smut|ecchi|doujinshi|eroge|uncensored|overflow|bible black|boku no pico|redo of healer|kaifuku jutsushi|interspecies reviewers|ishuzoku reviewers|high school dxd|highschool dxd|kiss x sis|secret class|sweet guy|silent war|stepmother'?s friends|queen bee|touch to unlock|brawling go|masterpiece the animation|mankitsu happening|shoujo ramune|kuroinu|taimanin|oni chichi|itadaki seieki)\b""",
        RegexOption.IGNORE_CASE
    )

    fun start(): Int {
        if (running.get()) return port
        hydratePersistedCaches()
        val socket = try {
            ServerSocket(port, 64, InetAddress.getByName("127.0.0.1"))
        } catch (_: Exception) {
            ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"))
        }
        serverSocket = socket
        port = socket.localPort
        running.set(true)

        acceptExecutor.execute {
            while (running.get()) {
                try {
                    val client = socket.accept()
                    workerPool.execute { handleClient(client) }
                } catch (_: Exception) {
                    if (!running.get()) break
                }
            }
        }
        return port
    }

    fun stop() {
        running.set(false)
        runCatching { serverSocket?.close() }
        runCatching { acceptExecutor.shutdownNow() }
        runCatching { workerPool.shutdownNow() }
    }

    private data class HttpRequest(
        val method: String,
        val path: String,
        val query: Map<String, String>,
        val headers: Map<String, String>,
        val body: ByteArray
    )

    private fun readHttpRequest(input: InputStream): HttpRequest? {
        val buf = BufferedInputStream(input, 8192)
        val headerBytes = ByteArrayOutputStream()
        var prev1 = 0
        var prev2 = 0
        var prev3 = 0
        var total = 0
        while (total < 65536) {
            val b = buf.read()
            if (b == -1) return null
            headerBytes.write(b)
            total++
            if (prev3 == '\r'.code && prev2 == '\n'.code && prev1 == '\r'.code && b == '\n'.code) {
                break
            }
            prev3 = prev2
            prev2 = prev1
            prev1 = b
        }

        val headerStr = headerBytes.toString("UTF-8")
        val lines = headerStr.split("\r\n")
        if (lines.isEmpty()) return null
        val reqParts = lines[0].split(" ")
        if (reqParts.size < 2) return null

        val method = reqParts[0].uppercase(Locale.US)
        val rawTarget = reqParts[1]
        val qIdx = rawTarget.indexOf('?')
        val rawPath = if (qIdx >= 0) rawTarget.substring(0, qIdx) else rawTarget
        val rawQuery = if (qIdx >= 0) rawTarget.substring(qIdx + 1) else ""

        val headers = HashMap<String, String>()
        for (i in 1 until lines.size) {
            val line = lines[i]
            val colon = line.indexOf(':')
            if (colon > 0) {
                headers[line.substring(0, colon).trim().lowercase(Locale.US)] =
                    line.substring(colon + 1).trim()
            }
        }

        val contentLength = headers["content-length"]?.toIntOrNull()?.coerceIn(0, 4 * 1024 * 1024) ?: 0
        val body = if (contentLength > 0) {
            val out = ByteArray(contentLength)
            var read = 0
            while (read < contentLength) {
                val n = buf.read(out, read, contentLength - read)
                if (n <= 0) break
                read += n
            }
            if (read == contentLength) out else out.copyOf(read)
        } else {
            ByteArray(0)
        }

        val queryMap = LinkedHashMap<String, String>()
        if (rawQuery.isNotEmpty()) {
            for (pair in rawQuery.split('&')) {
                if (pair.isEmpty()) continue
                val eq = pair.indexOf('=')
                val k = decodeUrlComponent(if (eq >= 0) pair.substring(0, eq) else pair)
                val v = if (eq >= 0) decodeUrlComponent(pair.substring(eq + 1)) else ""
                queryMap[k] = v
            }
        }

        return HttpRequest(method, decodeUrlComponent(rawPath), queryMap, headers, body)
    }

    private fun handleClient(socket: Socket) {
        try {
            socket.soTimeout = 20000
            val req = readHttpRequest(socket.getInputStream()) ?: return
            val out = socket.getOutputStream()

            if (req.method == "OPTIONS") {
                writeResponse(out, 204, "text/plain", ByteArray(0))
                return
            }

            if (req.path.startsWith("/api/")) {
                handleApi(req, out)
            } else {
                handleStaticAsset(req.path, out)
            }
        } catch (_: Exception) {
            // Ignore closed client sockets
        } finally {
            runCatching { socket.close() }
        }
    }

    private fun handleStaticAsset(rawPath: String, out: OutputStream) {
        var rel = rawPath.trimStart('/').replace("..", "")
        if (rel.isEmpty() || rel == "/") rel = "index.html"

        val candidates = if (rel.contains('.')) {
            listOf("webapp/$rel", "webapp/index.html")
        } else {
            listOf("webapp/$rel", "webapp/$rel/index.html", "webapp/index.html")
        }

        for (assetPath in candidates) {
            val bytes = readAssetBytes(assetPath)
            if (bytes != null) {
                val mime = guessMimeType(assetPath)
                val cacheHeader = if (assetPath.contains("/assets/")) {
                    "public, max-age=31536000, immutable"
                } else {
                    "no-cache"
                }
                writeResponse(
                    out,
                    200,
                    mime,
                    bytes,
                    mapOf("Cache-Control" to cacheHeader)
                )
                return
            }
        }

        writeJson(out, 404, """{"error":"Asset not found"}""")
    }

    private fun otaDir(): File = File(context.filesDir, "webapp_ota")

    private fun readAssetBytes(assetPath: String): ByteArray? {
        val rel = assetPath.removePrefix("webapp/").trimStart('/')
        if (rel.isNotEmpty() && !rel.contains("..")) {
            val otaFile = File(otaDir(), rel)
            if (otaFile.exists() && otaFile.isFile) {
                val data = runCatching { otaFile.readBytes() }.getOrNull()
                if (data != null && data.isNotEmpty()) return data
            }
        }
        return try {
            context.assets.open(assetPath).use { it.readBytes() }
        } catch (_: Exception) {
            null
        }
    }

    @Volatile
    private var otaSyncInProgress = false

    fun syncOtaAssetsFromLive(extraBases: List<String> = emptyList()): Boolean {
        if (otaSyncInProgress) return false
        otaSyncInProgress = true
        try {
            val bases = (extraBases + getLiveSyncBases())
                .map { it.trim().trimEnd('/') }
                .filter { it.startsWith("http") }
                .distinct()
            for (base in bases) {
                val htmlBytes = downloadLiveBytes("$base/index.html", 8000) ?: continue
                val html = String(htmlBytes, StandardCharsets.UTF_8)
                if (!html.contains("id=\"root\"") && !html.contains("id='root'")) continue

                val existingIndex = File(otaDir(), "index.html")
                if (existingIndex.exists() && runCatching { existingIndex.readBytes().contentEquals(htmlBytes) }.getOrDefault(false)) {
                    prefs.edit().putLong("ota_synced_at_ms", System.currentTimeMillis()).apply()
                    return true
                }

                val assetRefs = LinkedHashSet<String>()
                val attrRegex = Regex("""(?:src|href)=["'](/[^"'?#\s]+)["']""", RegexOption.IGNORE_CASE)
                attrRegex.findAll(html).forEach { match ->
                    val ref = match.groupValues[1].trimStart('/')
                    if (ref.isNotEmpty() && !ref.contains("..") && (ref.startsWith("assets/") || ref.endsWith(".webmanifest") || ref.endsWith(".png") || ref.endsWith(".svg") || ref.endsWith(".js") || ref.endsWith(".css"))) {
                        assetRefs.add(ref)
                    }
                }
                assetRefs.add("manifest.webmanifest")

                val staging = File(context.filesDir, "webapp_ota_staging")
                runCatching { staging.deleteRecursively() }
                staging.mkdirs()
                File(staging, "index.html").writeBytes(htmlBytes)

                var criticalMissing = false
                for (rel in assetRefs) {
                    val data = downloadLiveBytes("$base/$rel", 10000)
                    if (data != null && data.isNotEmpty()) {
                        val dest = File(staging, rel)
                        dest.parentFile?.mkdirs()
                        dest.writeBytes(data)
                    } else if (rel.startsWith("assets/") && (rel.endsWith(".js") || rel.endsWith(".css"))) {
                        criticalMissing = true
                        break
                    }
                }

                if (!criticalMissing) {
                    val target = otaDir()
                    runCatching { target.deleteRecursively() }
                    if (staging.renameTo(target)) {
                        prefs.edit().putLong("ota_synced_at_ms", System.currentTimeMillis()).apply()
                        return true
                    }
                } else {
                    runCatching { staging.deleteRecursively() }
                }
            }
            return false
        } finally {
            otaSyncInProgress = false
        }
    }

    private fun downloadLiveBytes(urlStr: String, timeoutMs: Int): ByteArray? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = true
                setRequestProperty("Accept", "*/*")
                setRequestProperty("User-Agent", "SorakaTV-Android-OTA/${BuildConfig.VERSION_NAME}")
            }
            if (conn.responseCode in 200..299) {
                conn.inputStream.use { it.readBytes() }
            } else {
                null
            }
        } catch (_: Exception) {
            null
        } finally {
            runCatching { conn?.disconnect() }
        }
    }

    private fun guessMimeType(path: String): String {
        val lower = path.lowercase(Locale.US)
        return when {
            lower.endsWith(".html") -> "text/html; charset=utf-8"
            lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript; charset=utf-8"
            lower.endsWith(".css") -> "text/css; charset=utf-8"
            lower.endsWith(".json") -> "application/json; charset=utf-8"
            lower.endsWith(".webmanifest") -> "application/manifest+json; charset=utf-8"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
            lower.endsWith(".webp") -> "image/webp"
            lower.endsWith(".svg") -> "image/svg+xml"
            lower.endsWith(".ico") -> "image/x-icon"
            lower.endsWith(".woff2") -> "font/woff2"
            lower.endsWith(".woff") -> "font/woff"
            else -> "application/octet-stream"
        }
    }

    private fun handleApi(req: HttpRequest, out: OutputStream) {
        val path = req.path
        val q = req.query
        val bodyStr = if (req.body.isNotEmpty()) String(req.body, StandardCharsets.UTF_8) else "{}"
        val bodyJson = runCatching { JSONObject(bodyStr) }.getOrElse { JSONObject() }

        when {
            path == "/api/health" -> {
                val otaSyncedAt = prefs.getLong("ota_synced_at_ms", 0L)
                writeJson(out, 200, """{"ok":true,"mode":"android-standalone","port":$port,"otaSyncedAtMs":$otaSyncedAt}""")
            }

            path == "/api/apk-meta" -> {
                val otaSyncedAt = prefs.getLong("ota_synced_at_ms", 0L)
                val cfg = JSONObject().apply {
                    put("appName", "soraka.tv")
                    put("applicationId", "tv.soraka.app")
                    put("versionName", BuildConfig.VERSION_NAME)
                    put("versionCode", BuildConfig.VERSION_CODE)
                }
                val res = JSONObject().apply {
                    put("available", true)
                    put("apkReady", true)
                    put("apkSizeBytes", 0)
                    put("apkDownloadUrl", "/api/download-apk")
                    put("otaSyncedAtMs", otaSyncedAt)
                    put("config", cfg)
                }
                writeJson(out, 200, res.toString())
            }

            path == "/api/ads/config" -> {
                writeJson(out, 200, JSONObject().put("adConfig", defaultAdConfig()).toString())
            }

            path == "/api/ads/track-view" -> {
                val userKey = q["userKey"] ?: bodyJson.optString("userKey", "guest").lowercase(Locale.US)
                val itemKey = bodyJson.optString("itemKey", "")
                val cust = loadCustomization(userKey)
                val unlocked = cust.optJSONArray("unlockedItems") ?: JSONArray()
                if (itemKey.isNotEmpty() && !jsonArrayContains(unlocked, itemKey)) {
                    unlocked.put(itemKey)
                }
                cust.put("unlockedItems", unlocked)
                cust.put("adsWatchedCount", cust.optInt("adsWatchedCount", 0) + 1)
                cust.put("adCredits", cust.optInt("adCredits", 0) + 1)
                saveCustomization(userKey, cust)
                writeJson(out, 200, JSONObject().put("ok", true).put("customization", cust).toString())
            }

            path == "/api/customization" && req.method == "GET" -> {
                val userKey = (q["userKey"] ?: q["email"] ?: "guest").trim().lowercase(Locale.US).ifEmpty { "guest" }
                val hasStored = prefs.contains("cust_$userKey")
                writeJson(
                    out,
                    200,
                    JSONObject()
                        .put("customization", loadCustomization(userKey))
                        .put("hasStoredCustomization", hasStored)
                        .toString()
                )
            }

            path == "/api/customization" && req.method == "PUT" -> {
                val userKey = bodyJson.optString("userKey", bodyJson.optString("email", "guest")).trim().lowercase(Locale.US).ifEmpty { "guest" }
                val incoming = bodyJson.optJSONObject("customization") ?: loadCustomization(userKey)
                saveCustomization(userKey, incoming)
                writeJson(
                    out,
                    200,
                    JSONObject()
                        .put("customization", incoming)
                        .put("hasStoredCustomization", true)
                        .toString()
                )
            }

            path.startsWith("/api/admin/") || path.startsWith("/api/mature-hub") || path.startsWith("/api/notifications/") -> {
                relayToLiveServer(req, out)
            }

            path == "/api/user/status" -> {
                val email = (q["email"] ?: "").trim().lowercase(Locale.US)
                val displayName = (q["displayName"] ?: "").trim()
                val uid = (q["uid"] ?: "").trim()
                val provider = (q["provider"] ?: "").trim()
                val platform = (q["platform"] ?: "android_apk").trim().ifEmpty { "android_apk" }
                val isSuper = isSuperAdminEmail(email)
                var handled = false
                val queryBuilder = StringBuilder("email=${encodeUrl(email)}&platform=${encodeUrl(platform)}")
                if (displayName.isNotEmpty()) queryBuilder.append("&displayName=${encodeUrl(displayName)}")
                if (uid.isNotEmpty()) queryBuilder.append("&uid=${encodeUrl(uid)}")
                if (provider.isNotEmpty()) queryBuilder.append("&provider=${encodeUrl(provider)}")
                val qs = queryBuilder.toString()
                for (liveBase in getLiveSyncBases()) {
                    try {
                        val targetUrl = URL("$liveBase/api/user/status?$qs")
                        val conn = targetUrl.openConnection() as HttpURLConnection
                        conn.connectTimeout = 5000
                        conn.readTimeout = 7000
                        if (conn.responseCode in 200..299) {
                            val bytes = conn.inputStream.use { it.readBytes() }
                            writeResponse(out, 200, "application/json; charset=utf-8", bytes)
                            handled = true
                            break
                        }
                    } catch (_: Exception) {
                        // try next live sync base
                    }
                }
                if (!handled) {
                    val res = JSONObject().apply {
                        put("status", if (isSuper) "whitelisted" else "active")
                        put("tier", if (isSuper) "ultimate" else "free")
                        put("role", if (isSuper) "super_admin" else "member")
                        put("pendingPayment", JSONObject.NULL)
                    }
                    writeJson(out, 200, res.toString())
                }
            }

            path == "/api/users/heartbeat" -> {
                val email = bodyJson.optString("email", "").trim().lowercase(Locale.US)
                val displayName = bodyJson.optString("displayName", "Soraka Viewer")
                val isSuper = isSuperAdminEmail(email)
                val enrichedJson = JSONObject(bodyJson.toString()).apply {
                    if (optString("platform", "").isBlank()) {
                        put("platform", "android_apk")
                    }
                }
                val payloadBytes = enrichedJson.toString().toByteArray(Charsets.UTF_8)
                val bases = getLiveSyncBases()
                var handled = false
                var respondedBase: String? = null
                for (liveBase in bases) {
                    try {
                        val targetUrl = URL("$liveBase/api/users/heartbeat")
                        val conn = targetUrl.openConnection() as HttpURLConnection
                        conn.requestMethod = "POST"
                        conn.connectTimeout = 6000
                        conn.readTimeout = 8000
                        conn.setRequestProperty("Content-Type", "application/json")
                        conn.doOutput = true
                        conn.outputStream.use { it.write(payloadBytes) }
                        if (conn.responseCode in 200..299) {
                            val bytes = conn.inputStream.use { it.readBytes() }
                            writeResponse(out, 200, "application/json; charset=utf-8", bytes)
                            handled = true
                            respondedBase = liveBase
                            break
                        }
                    } catch (_: Exception) {
                        // try next live sync base
                    }
                }
                // Dual-server fanout: mirror heartbeat to any remaining live sync servers asynchronously
                val remainingBases = bases.filter { it != respondedBase }
                if (remainingBases.isNotEmpty() && email.contains("@")) {
                    Thread {
                        for (extraBase in remainingBases) {
                            try {
                                val targetUrl = URL("$extraBase/api/users/heartbeat")
                                val conn = targetUrl.openConnection() as HttpURLConnection
                                conn.requestMethod = "POST"
                                conn.connectTimeout = 6000
                                conn.readTimeout = 8000
                                conn.setRequestProperty("Content-Type", "application/json")
                                conn.doOutput = true
                                conn.outputStream.use { it.write(payloadBytes) }
                                conn.responseCode
                                conn.disconnect()
                            } catch (_: Exception) {
                                // Best-effort secondary sync
                            }
                        }
                    }.start()
                }
                if (!handled) {
                    val u = JSONObject().apply {
                        put("email", email)
                        put("displayName", displayName)
                        put("platform", "android_apk")
                        put("tier", if (isSuper) "ultimate" else "free")
                        put("status", if (isSuper) "whitelisted" else "active")
                        put("role", if (isSuper) "super_admin" else "member")
                        put("lastSeenMs", System.currentTimeMillis())
                    }
                    writeJson(out, 200, JSONObject().put("user", u).put("pendingPayment", JSONObject.NULL).toString())
                }
            }

            path == "/api/payments/submit" -> {
                var handled = false
                for (liveBase in getLiveSyncBases()) {
                    try {
                        val targetUrl = URL("$liveBase/api/payments/submit")
                        val conn = targetUrl.openConnection() as HttpURLConnection
                        conn.requestMethod = "POST"
                        conn.connectTimeout = 3000
                        conn.readTimeout = 4500
                        conn.setRequestProperty("Content-Type", "application/json")
                        conn.doOutput = true
                        conn.outputStream.use { it.write(req.body) }
                        val code = conn.responseCode
                        if (code in 200..499) {
                            val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
                            val bytes = stream?.use { it.readBytes() } ?: ByteArray(0)
                            writeResponse(out, code, "application/json; charset=utf-8", bytes)
                            handled = true
                            break
                        }
                    } catch (_: Exception) {
                        // try next live sync base
                    }
                }
                if (!handled) {
                    val email = bodyJson.optString("email", "")
                    val payment = JSONObject().apply {
                        put("id", "pay-${System.currentTimeMillis()}")
                        put("email", email)
                        put("displayName", bodyJson.optString("displayName", "Soraka Viewer"))
                        put("requestedTier", bodyJson.optString("tier", "vip"))
                        put("billingCycle", bodyJson.optString("billingCycle", "monthly"))
                        put("paymentMethod", bodyJson.optString("paymentMethod", "bKash"))
                        put("status", "pending")
                        put("createdAtMs", System.currentTimeMillis())
                    }
                    writeJson(out, 200, JSONObject().put("ok", true).put("payment", payment).put("currentTier", "free").toString())
                }
            }

            path.startsWith("/api/artwork/") -> {
                val title = q["title"] ?: "soraka.tv"
                val svg = buildArtworkSvg(title)
                writeResponse(out, 200, "image/svg+xml; charset=utf-8", svg.toByteArray(StandardCharsets.UTF_8))
            }

            path == "/api/image-proxy" || path == "/api/manga/image" -> {
                handleImageProxy(q, out)
            }

            path == "/api/video-proxy" -> {
                handleVideoProxy(q, req.headers, out)
            }

            path == "/api/home-feed" -> {
                val refresh = q["refresh"] == "1"
                val cached = homeFeedCache
                if (!refresh && cached != null && System.currentTimeMillis() < cached.expiresAtMs) {
                    writeJson(out, 200, cached.value)
                    return
                }
                val payload = buildHomeFeed()
                val parsed = runCatching { JSONObject(payload) }.getOrNull()
                val hasItems = parsed != null && (
                    (parsed.optJSONArray("ongoing")?.length() ?: 0) > 0 ||
                    (parsed.optJSONArray("completed")?.length() ?: 0) > 0 ||
                    (parsed.optJSONArray("trending")?.length() ?: 0) > 0 ||
                    (parsed.optJSONArray("manga")?.length() ?: 0) > 0
                )
                val finalPayload = if (hasItems) {
                    homeFeedCache = CacheEntry(System.currentTimeMillis() + 15 * 60_000L, payload)
                    persistJsonCache("cache_home_feed", payload)
                    payload
                } else {
                    cached?.value ?: prefs.getString("cache_home_feed", null) ?: payload
                }
                writeJson(out, 200, finalPayload)
            }

            path == "/api/manga-feed" -> {
                val refresh = q["refresh"] == "1"
                val cached = mangaFeedCache
                if (!refresh && cached != null && System.currentTimeMillis() < cached.expiresAtMs) {
                    writeJson(out, 200, cached.value)
                    return
                }
                val payload = buildMangaFeed()
                val parsed = runCatching { JSONObject(payload) }.getOrNull()
                val hasItems = parsed != null && (
                    (parsed.optJSONArray("trending")?.length() ?: 0) > 0 ||
                    (parsed.optJSONArray("latestReleases")?.length() ?: 0) > 0 ||
                    (parsed.optJSONArray("manhwa")?.length() ?: 0) > 0 ||
                    (parsed.optJSONArray("manga")?.length() ?: 0) > 0
                )
                val finalPayload = if (hasItems) {
                    mangaFeedCache = CacheEntry(System.currentTimeMillis() + 15 * 60_000L, payload)
                    persistJsonCache("cache_manga_feed", payload)
                    payload
                } else {
                    cached?.value ?: prefs.getString("cache_manga_feed", null) ?: payload
                }
                writeJson(out, 200, finalPayload)
            }

            path == "/api/schedule" -> {
                val refresh = q["refresh"] == "1"
                val cached = scheduleCache
                if (!refresh && cached != null && System.currentTimeMillis() < cached.expiresAtMs) {
                    writeJson(out, 200, cached.value)
                    return
                }
                val payload = buildScheduleFeed()
                val parsed = runCatching { JSONObject(payload) }.getOrNull()
                val hasEntries = (parsed?.optJSONArray("entries")?.length() ?: 0) > 0
                val finalPayload = if (hasEntries) {
                    scheduleCache = CacheEntry(System.currentTimeMillis() + 15 * 60_000L, payload)
                    persistJsonCache("cache_schedule_feed", payload)
                    payload
                } else {
                    cached?.value ?: prefs.getString("cache_schedule_feed", null) ?: payload
                }
                writeJson(out, 200, finalPayload)
            }

            path == "/api/news-pulse" -> {
                val refresh = q["refresh"] == "1"
                val cached = newsPulseCache
                if (!refresh && cached != null && System.currentTimeMillis() < cached.expiresAtMs) {
                    writeJson(out, 200, cached.value)
                    return
                }
                val payload = buildNewsPulse()
                newsPulseCache = CacheEntry(System.currentTimeMillis() + 5 * 60_000L, payload)
                writeJson(out, 200, payload)
            }

            path == "/api/infinite-feed" -> {
                val type = q["type"] ?: "anime"
                val page = (q["page"]?.toIntOrNull() ?: 1).coerceIn(1, 300)
                val genre = q["genre"] ?: ""
                val formatFilter = q["format"] ?: ""
                writeJson(out, 200, buildInfiniteFeed(type, page, genre, formatFilter))
            }

            path == "/api/universal-search" -> {
                val query = (q["q"] ?: "").trim()
                val mode = if (q["mode"] == "normal") "normal" else "universal"
                val typeFilter = q["type"] ?: "All"
                val includeAdult = q["includeAdult"] == "1" || q["includeAdult"] == "true"
                val browse = q["browse"] == "1"
                writeJson(out, 200, buildUniversalSearch(query, mode, typeFilter, includeAdult, browse))
            }

            path.startsWith("/api/sanka/anime/") -> {
                val animeId = path.removePrefix("/api/sanka/anime/").trim('/').replace(Regex("[^a-zA-Z0-9_-]"), "")
                val provider = (q["provider"] ?: inferProviderFromId(q["id"] ?: animeId)).lowercase(Locale.US)
                val itemJson = fetchSankaDetail(provider, animeId)
                if (itemJson != null) {
                    writeJson(out, 200, JSONObject().put("item", itemJson).toString())
                } else {
                    writeJson(out, 404, """{"error":"Anime not found"}""")
                }
            }

            path == "/api/resolve-anime" -> {
                val title = (q["title"] ?: "").trim()
                val includeAdult = q["includeAdult"] == "1" || q["includeAdult"] == "true"
                val item = resolveAnimeByTitle(title, includeAdult)
                if (item != null) {
                    writeJson(out, 200, JSONObject().put("item", item).toString())
                } else {
                    writeJson(out, 200, """{"item":null}""")
                }
            }

            path == "/api/stream/audio-tracks" -> {
                val title = (q["title"] ?: "").trim()
                val ep = ((q["ep"] ?: q["episode"])?.toIntOrNull() ?: 1).coerceAtLeast(1)
                val mediaType = q["mediaType"] ?: "Anime"
                writeJson(out, 200, resolveGlobalAudioTracksJson(title, ep, mediaType))
            }

            path == "/api/stream/episode" || path.startsWith("/api/sanka/episode/") -> {
                val episodeId = (q["episodeId"] ?: path.removePrefix("/api/sanka/episode/"))
                    .trim('/').replace(Regex("[^a-zA-Z0-9_-]"), "")
                val provider = (q["provider"] ?: "otakudesu").lowercase(Locale.US)
                val data = resolveEpisodeStream(provider, episodeId)
                if (data != null) {
                    writeJson(out, 200, data)
                } else {
                    writeJson(out, 404, """{"error":"Episode stream not found"}""")
                }
            }

            path == "/api/stream/resolve-by-title" -> {
                val title = (q["title"] ?: "").trim()
                val ep = ((q["ep"] ?: q["episode"])?.toIntOrNull() ?: 1).coerceAtLeast(1)
                val mediaType = q["mediaType"] ?: "Anime"
                val includeAdult = q["includeAdult"] == "1" || q["includeAdult"] == "true"
                writeJson(out, 200, resolveStreamByTitle(title, ep, mediaType, includeAdult))
            }

            path == "/api/stream/server" || path.startsWith("/api/sanka/server/") -> {
                val serverId = (q["serverId"] ?: path.removePrefix("/api/sanka/server/")).trim('/')
                val provider = (q["provider"] ?: "otakudesu").lowercase(Locale.US)
                writeJson(out, 200, resolveServerUrlJson(serverId, provider))
            }

            path == "/api/anime-video" -> {
                val title = (q["title"] ?: "").trim()
                val ep = (q["ep"]?.toIntOrNull() ?: 1).coerceAtLeast(1)
                writeJson(out, 200, searchYoutubeAnimeEpisode(title, ep))
            }

            path == "/api/anime-trailer" -> {
                val title = (q["title"] ?: "").trim()
                writeJson(out, 200, searchYoutubeTrailer(title))
            }

            path == "/api/anime/skip-times" -> {
                val malId = q["malId"]?.toIntOrNull() ?: 0
                val title = (q["title"] ?: "").trim()
                val ep = (q["episode"]?.toIntOrNull() ?: 1).coerceAtLeast(1)
                val duration = (q["duration"]?.toIntOrNull() ?: 0).coerceAtLeast(0)
                writeJson(out, 200, fetchAniSkipTimesJson(malId, title, ep, duration))
            }

            path == "/api/anime/music" -> {
                val title = (q["title"] ?: "").trim()
                writeJson(out, 200, fetchAnimeMusic(title))
            }

            path == "/api/anime/linked-manga" -> {
                val title = (q["title"] ?: "").trim()
                writeJson(out, 200, fetchLinkedManga(title))
            }

            path.startsWith("/api/manga/") && path.endsWith("/chapters") -> {
                val id = path.removePrefix("/api/manga/").removeSuffix("/chapters").trim('/')
                val titleHint = (q["title"] ?: "").trim()
                val src = (q["source"] ?: "auto").lowercase(Locale.US)
                val includeAdult = q["includeAdult"] == "1" || q["includeAdult"] == "true"
                writeJson(out, 200, fetchMangaChapters(id, titleHint, src, includeAdult))
            }

            path.startsWith("/api/manga/chapter/") && path.endsWith("/pages") -> {
                val rawParam = path.removePrefix("/api/manga/chapter/").removeSuffix("/pages").trim('/')
                val decodedParam = runCatching { URLDecoder.decode(rawParam, "UTF-8") }.getOrDefault(rawParam)
                val extId = (q["externalChapterId"] ?: "").trim().ifEmpty {
                    if (decodedParam.startsWith("wc:") || decodedParam.startsWith("mp:") || decodedParam.startsWith("komiku:")) decodedParam else ""
                }
                val titleHint = (q["title"] ?: "").trim()
                val chNum = (q["chapter"]?.toIntOrNull() ?: 1).coerceAtLeast(1)
                writeJson(out, 200, fetchMangaChapterPages(extId, titleHint, chNum))
            }

            path == "/api/subtitles/search" -> {
                val title = (q["title"] ?: q["q"] ?: "").trim()
                val query = (q["q"] ?: "").trim()
                val season = q["season"]?.toIntOrNull()
                val episode = (q["episode"]?.toIntOrNull() ?: 1).coerceAtLeast(1)
                val mediaType = q["mediaType"] ?: "Anime"
                val imdbId = (q["imdbId"] ?: "").trim()
                if (title.isEmpty() && query.isEmpty() && imdbId.isEmpty()) {
                    writeJson(out, 400, """{"error":"Missing title or query"}""")
                } else {
                    writeJson(
                        out,
                        200,
                        searchOnlineSubtitlesJson(title, query, season, episode, mediaType, imdbId)
                    )
                }
            }

            path == "/api/subtitles/fetch" -> {
                val targetUrl = (q["url"] ?: "").trim()
                if (!isAllowedPublicSubtitleUrl(targetUrl)) {
                    writeJson(out, 400, """{"error":"Blocked or invalid subtitle URL"}""")
                } else {
                    val result = fetchAndParseOnlineSubtitleJson(targetUrl)
                    if (result != null) {
                        writeJson(out, 200, result)
                    } else {
                        writeJson(out, 400, """{"error":"Could not load or parse subtitle file"}""")
                    }
                }
            }

            path == "/api/subtitles/translate" && req.method == "POST" -> {
                val cuesArr = bodyJson.optJSONArray("cues")
                val targetLang = bodyJson.optString("targetLang", "bn").trim().lowercase(Locale.US)
                val sourceLang = bodyJson.optString("sourceLang", "auto").trim().lowercase(Locale.US)
                if (cuesArr == null || cuesArr.length() == 0) {
                    writeJson(out, 400, """{"error":"Missing subtitle cues"}""")
                } else {
                    writeJson(out, 200, translateSubtitleCuesJson(cuesArr, targetLang, sourceLang))
                }
            }

            path.startsWith("/api/watch-party/") || path.startsWith("/api/cast/") -> {
                writeJson(out, 200, """{"ok":true,"room":null,"session":null,"devices":[]}""")
            }

            else -> {
                writeJson(out, 404, """{"error":"Unknown local endpoint"}""")
            }
        }
    }

    // -------------------------------------------------------------------------
    // Home Feed (Sanka + AniList + Kitsu strict artwork matching)
    // -------------------------------------------------------------------------
    private fun buildHomeFeed(): String {
        val ani = fetchAniListHomeSections()
        val sanka = fetchSankaHomeRaw()

        val shikiPopularAnime = if (ani.trending.length() == 0 || (sanka.first.length() == 0 && ani.ongoingFallback.length() == 0)) {
            fetchShikimoriPopular("animes", 14)
        } else {
            emptyList()
        }
        val jikanPopularAnime = if (ani.trending.length() == 0 && shikiPopularAnime.isEmpty()) {
            fetchJikanTop("anime", 1)
        } else {
            emptyList()
        }
        val animeBackupPool = if (shikiPopularAnime.isNotEmpty()) shikiPopularAnime else jikanPopularAnime

        val shikiPopularManga = if (ani.manga.length() == 0) {
            fetchShikimoriPopular("mangas", 12)
        } else {
            emptyList()
        }
        val jikanPopularManga = if (ani.manga.length() == 0 && shikiPopularManga.isEmpty()) {
            fetchJikanTop("manga", 1)
        } else {
            emptyList()
        }
        val mangaBackupPool = if (shikiPopularManga.isNotEmpty()) shikiPopularManga else jikanPopularManga

        val ongoing = when {
            sanka.first.length() > 0 -> sanka.first
            ani.ongoingFallback.length() > 0 -> ani.ongoingFallback
            else -> JSONArray().apply { animeBackupPool.take(12).forEach { put(it) } }
        }
        val completed = when {
            sanka.second.length() > 0 -> sanka.second
            ani.completedFallback.length() > 0 -> ani.completedFallback
            else -> JSONArray().apply { animeBackupPool.drop(4).take(12).ifEmpty { animeBackupPool.take(12) }.forEach { put(it) } }
        }
        val trending = if (ani.trending.length() > 0) ani.trending else JSONArray().apply {
            val pool = if (animeBackupPool.isNotEmpty()) animeBackupPool.take(5) else {
                (0 until min(5, ongoing.length())).map { JSONObject(ongoing.getJSONObject(it).toString()) }
            }
            pool.forEachIndexed { idx, rawItem ->
                val item = JSONObject(rawItem.toString())
                item.put("sourceLabel", "Now Trending #${idx + 1}")
                put(item)
            }
        }
        val manga = when {
            ani.manga.length() > 0 -> ani.manga
            mangaBackupPool.isNotEmpty() -> JSONArray().apply { mangaBackupPool.take(12).forEach { put(it) } }
            else -> queryMangaDex("solo", false)
        }

        val sources = JSONArray()
        if (sanka.first.length() > 0 || sanka.second.length() > 0) sources.put("Sanka Vollerei / Otakudesu Live")
        if (ani.trending.length() > 0 || ani.manga.length() > 0) sources.put("AniList Worldwide")
        if (shikiPopularAnime.isNotEmpty() || shikiPopularManga.isNotEmpty()) sources.put("Shikimori / MAL Global Index")
        if (jikanPopularAnime.isNotEmpty() || jikanPopularManga.isNotEmpty()) sources.put("Jikan / MAL Global Index")
        if (sources.length() == 0) sources.put("soraka.tv Local Engine")

        return JSONObject().apply {
            put("trending", filterSfwJsonArray(trending))
            put("ongoing", filterSfwJsonArray(ongoing))
            put("completed", filterSfwJsonArray(completed))
            put("manga", filterSfwJsonArray(manga))
            put("updatedAt", isoNow())
            put("sources", sources)
        }.toString()
    }

    private data class AniHome(
        val trending: JSONArray,
        val manga: JSONArray,
        val ongoingFallback: JSONArray,
        val completedFallback: JSONArray
    )

    private fun fetchAniListHomeSections(): AniHome {
        val gql = """
            query {
              trendingAnime: Page(page: 1, perPage: 5) {
                media(sort: [TRENDING_DESC, POPULARITY_DESC], type: ANIME, isAdult: false) {
                  id idMal type format status countryOfOrigin episodes nextAiringEpisode { episode } chapters averageScore popularity seasonYear siteUrl
                  startDate { year }
                  title { romaji english native }
                  genres description(asHtml: false)
                  coverImage { large extraLarge }
                  bannerImage
                  trailer { id site thumbnail }
                  studios(isMain: true) { nodes { name } }
                }
              }
              trendingManga: Page(page: 1, perPage: 12) {
                media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, isAdult: false) {
                  id idMal type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
                  startDate { year }
                  title { romaji english native }
                  genres description(asHtml: false)
                  coverImage { large extraLarge }
                  bannerImage
                }
              }
              releasingAnime: Page(page: 1, perPage: 12) {
                media(sort: [TRENDING_DESC, POPULARITY_DESC], type: ANIME, status: RELEASING, isAdult: false) {
                  id idMal type format status countryOfOrigin episodes nextAiringEpisode { episode } chapters averageScore popularity seasonYear siteUrl
                  startDate { year }
                  title { romaji english native }
                  genres description(asHtml: false)
                  coverImage { large extraLarge }
                  bannerImage
                  trailer { id site thumbnail }
                  studios(isMain: true) { nodes { name } }
                }
              }
              completedAnime: Page(page: 1, perPage: 12) {
                media(sort: [SCORE_DESC, POPULARITY_DESC], type: ANIME, status: FINISHED, isAdult: false) {
                  id idMal type format status countryOfOrigin episodes nextAiringEpisode { episode } chapters averageScore popularity seasonYear siteUrl
                  startDate { year }
                  title { romaji english native }
                  genres description(asHtml: false)
                  coverImage { large extraLarge }
                  bannerImage
                  trailer { id site thumbnail }
                  studios(isMain: true) { nodes { name } }
                }
              }
            }
        """.trimIndent()

        val root = postAniList(gql, null) ?: return AniHome(JSONArray(), JSONArray(), JSONArray(), JSONArray())
        val d = root.optJSONObject("data") ?: JSONObject()

        fun mapArr(key: String, trendingLabel: Boolean = false): JSONArray {
            val arr = JSONArray()
            val list = d.optJSONObject(key)?.optJSONArray("media") ?: return arr
            for (i in 0 until list.length()) {
                val mapped = mapAniListMedia(list.optJSONObject(i) ?: continue)
                if (trendingLabel) mapped.put("sourceLabel", "Now Trending #${i + 1}")
                arr.put(mapped)
            }
            return arr
        }

        return AniHome(
            trending = mapArr("trendingAnime", true),
            manga = mapArr("trendingManga"),
            ongoingFallback = mapArr("releasingAnime"),
            completedFallback = mapArr("completedAnime")
        )
    }

    private fun fetchSankaHomeRaw(): Pair<JSONArray, JSONArray> {
        val raw = httpGetString("$sankaBase/anime/home", 6500) ?: return Pair(JSONArray(), JSONArray())
        val json = runCatching { JSONObject(raw) }.getOrNull() ?: return Pair(JSONArray(), JSONArray())
        val data = json.optJSONObject("data") ?: return Pair(JSONArray(), JSONArray())
        val ongoingRaw = data.optJSONObject("ongoing")?.optJSONArray("animeList") ?: JSONArray()
        val completedRaw = data.optJSONObject("completed")?.optJSONArray("animeList") ?: JSONArray()

        val all = ArrayList<JSONObject>()
        for (i in 0 until ongoingRaw.length()) {
            all.add(mapSankaCard(ongoingRaw.optJSONObject(i) ?: continue, "ongoing", i))
        }
        val ongoingCount = all.size
        for (i in 0 until completedRaw.length()) {
            all.add(mapSankaCard(completedRaw.optJSONObject(i) ?: continue, "completed", i))
        }

        enrichItemsWithAniListAndKitsu(all, "ANIME")

        val ongoingOut = JSONArray()
        val completedOut = JSONArray()
        for (i in 0 until ongoingCount) ongoingOut.put(all[i])
        for (i in ongoingCount until all.size) completedOut.put(all[i])
        return Pair(ongoingOut, completedOut)
    }

    // -------------------------------------------------------------------------
    // Manga Feed
    // -------------------------------------------------------------------------
    private fun buildMangaFeed(): String {
        val gql = """
            query {
              trendingHero: Page(page: 1, perPage: 6) {
                media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, isAdult: false) {
                  id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
                  startDate { year } title { romaji english native } genres description(asHtml: false)
                  coverImage { large extraLarge } bannerImage
                }
              }
              manhwa: Page(page: 1, perPage: 12) {
                media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, countryOfOrigin: KR, isAdult: false) {
                  id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
                  startDate { year } title { romaji english native } genres description(asHtml: false)
                  coverImage { large extraLarge } bannerImage
                }
              }
              manga: Page(page: 1, perPage: 12) {
                media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, countryOfOrigin: JP, isAdult: false) {
                  id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
                  startDate { year } title { romaji english native } genres description(asHtml: false)
                  coverImage { large extraLarge } bannerImage
                }
              }
              manhua: Page(page: 1, perPage: 12) {
                media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, countryOfOrigin: CN, isAdult: false) {
                  id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
                  startDate { year } title { romaji english native } genres description(asHtml: false)
                  coverImage { large extraLarge } bannerImage
                }
              }
            }
        """.trimIndent()
        val root = postAniList(gql, null)
        val d = root?.optJSONObject("data") ?: JSONObject()

        fun mapSection(k: String): JSONArray {
            val out = JSONArray()
            val list = d.optJSONObject(k)?.optJSONArray("media") ?: return out
            for (i in 0 until list.length()) {
                out.put(mapAniListMedia(list.optJSONObject(i) ?: continue))
            }
            return out
        }

        var trending = mapSection("trendingHero")
        var manhwa = mapSection("manhwa")
        var manga = mapSection("manga")
        var manhua = mapSection("manhua")
        var comics = queryMangaDexGlobalComics()

        if (trending.length() == 0 || (manhwa.length() == 0 && manga.length() == 0 && manhua.length() == 0)) {
            val backupPool = ArrayList<JSONObject>()
            backupPool.addAll(fetchShikimoriPopular("mangas", 24))
            if (backupPool.isEmpty()) {
                backupPool.addAll(fetchJikanTop("manga", 1))
            }
            if (backupPool.isNotEmpty()) {
                if (trending.length() == 0) {
                    trending = JSONArray().apply { backupPool.take(6).forEach { put(it) } }
                }
                if (manga.length() == 0) {
                    val jp = backupPool.filter { it.optString("mediaType").equals("Manga", true) }.ifEmpty { backupPool }
                    manga = JSONArray().apply { jp.take(12).forEach { put(it) } }
                }
                if (manhwa.length() == 0) {
                    val kr = backupPool.filter { it.optString("mediaType").equals("Manhwa", true) }.ifEmpty { backupPool.drop(2) }
                    manhwa = JSONArray().apply { kr.take(12).forEach { put(it) } }
                }
                if (manhua.length() == 0) {
                    val cn = backupPool.filter { it.optString("mediaType").equals("Manhua", true) }.ifEmpty { backupPool.drop(4) }
                    manhua = JSONArray().apply { cn.take(12).forEach { put(it) } }
                }
                if (comics.length() == 0) {
                    comics = JSONArray().apply { backupPool.takeLast(min(8, backupPool.size)).forEach { put(it) } }
                }
            }
        }

        val latest = JSONArray()
        for (i in 0 until min(6, manhwa.length())) latest.put(manhwa.getJSONObject(i))
        for (i in 0 until min(6, manga.length())) latest.put(manga.getJSONObject(i))

        return JSONObject().apply {
            put("trending", filterSfwJsonArray(trending))
            put("latestReleases", filterSfwJsonArray(if (latest.length() > 0) latest else trending))
            put("manhwa", filterSfwJsonArray(manhwa))
            put("manga", filterSfwJsonArray(manga))
            put("manhua", filterSfwJsonArray(manhua))
            put("comics", filterSfwJsonArray(comics))
            put("updatedAt", isoNow())
            put("sources", JSONArray().put("AniList Manga Index").put("Shikimori / Jikan Global").put("MangaDex Worldwide"))
        }.toString()
    }

    // -------------------------------------------------------------------------
    // Schedule & Intel News Pulse & Infinite Feed
    // -------------------------------------------------------------------------
    private fun buildScheduleFeed(): String {
        val nowSec = System.currentTimeMillis() / 1000L
        val startSec = nowSec - 12 * 3600L
        val endSec = nowSec + 7 * 86400L
        val dayNames = arrayOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
        val gql = """
            query (${"$"}start: Int, ${"$"}end: Int) {
              Page(page: 1, perPage: 36) {
                airingSchedules(airingAt_greater: ${"$"}start, airingAt_lesser: ${"$"}end, sort: TIME) {
                  id airingAt episode
                  media {
                    id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl isAdult
                    startDate { year } title { romaji english native } genres description(asHtml: false)
                    coverImage { large extraLarge } bannerImage trailer { id site }
                    studios(isMain: true) { nodes { name } }
                  }
                }
              }
            }
        """.trimIndent()
        val vars = JSONObject().put("start", startSec).put("end", endSec)
        val root = postAniList(gql, vars)
        val rawList = root?.optJSONObject("data")?.optJSONObject("Page")?.optJSONArray("airingSchedules") ?: JSONArray()
        val entries = JSONArray()
        val cal = java.util.Calendar.getInstance()
        for (i in 0 until rawList.length()) {
            val s = rawList.optJSONObject(i) ?: continue
            val media = s.optJSONObject("media") ?: continue
            if (media.optBoolean("isAdult", false)) continue
            val airingAtMs = s.optLong("airingAt", 0L) * 1000L
            cal.timeInMillis = airingAtMs
            val dayIdx = (cal.get(java.util.Calendar.DAY_OF_WEEK) - 1).coerceIn(0, 6)
            entries.put(JSONObject().apply {
                put("id", "sched-${s.optInt("id", i)}")
                put("mediaItem", mapAniListMedia(media))
                put("episodeNumber", s.optInt("episode", 1))
                put("airingAtMs", airingAtMs)
                put("dayKey", dayNames[dayIdx])
            })
        }
        return JSONObject().put("entries", entries).toString()
    }

    private fun buildNewsPulse(): String {
        val gql = """
            query {
              upcoming: Page(page: 1, perPage: 10) {
                media(sort: [POPULARITY_DESC], status: NOT_YET_RELEASED, type: ANIME, isAdult: false) {
                  id idMal type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
                  startDate { year } title { romaji english native } genres description(asHtml: false)
                  coverImage { large extraLarge } bannerImage studios(isMain: true) { nodes { name } }
                }
              }
              trending: Page(page: 1, perPage: 8) {
                media(sort: [TRENDING_DESC], type: ANIME, isAdult: false) {
                  id idMal type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
                  startDate { year } title { romaji english native } genres description(asHtml: false)
                  coverImage { large extraLarge } bannerImage studios(isMain: true) { nodes { name } }
                }
              }
            }
        """.trimIndent()
        val root = postAniList(gql, null)
        val d = root?.optJSONObject("data") ?: JSONObject()
        val upRaw = d.optJSONObject("upcoming")?.optJSONArray("media") ?: JSONArray()
        val trRaw = d.optJSONObject("trending")?.optJSONArray("media") ?: JSONArray()

        val upcomingHighlights = JSONArray()
        for (i in 0 until upRaw.length()) upcomingHighlights.put(mapAniListMedia(upRaw.optJSONObject(i) ?: continue))

        val articles = JSONArray()
        val now = System.currentTimeMillis()
        for (i in 0 until trRaw.length()) {
            val m = mapAniListMedia(trRaw.optJSONObject(i) ?: continue)
            articles.put(JSONObject().apply {
                put("id", "news-tr-${m.optString("id")}")
                put("title", "${m.optString("title")} Leads Live Simulcast Charts")
                put("summary", m.optString("synopsis").take(260))
                put("category", "Trending Pulse")
                put("source", "AniList Worldwide")
                put("publishedAtMs", now - i * 180_000L)
                put("imageUrl", m.optString("bannerUrl").ifEmpty { m.optString("coverUrl") })
                put("relatedMediaTitle", m.optString("title"))
                put("mediaType", m.optString("mediaType"))
            })
        }
        return JSONObject().apply {
            put("updatedAtMs", now)
            put("articles", articles)
            put("upcomingHighlights", upcomingHighlights)
        }.toString()
    }

    private fun buildInfiniteFeed(type: String, page: Int, genre: String, formatFilter: String): String {
        val aniType = if (type.equals("manga", true)) "MANGA" else "ANIME"
        val country = when (formatFilter) {
            "Manhwa" -> "KR"
            "Manhua", "Donghua" -> "CN"
            "Manga" -> "JP"
            else -> null
        }
        val gql = """
            query (${"$"}page: Int, ${"$"}type: MediaType, ${"$"}genre: [String], ${"$"}country: CountryCode) {
              Page(page: ${"$"}page, perPage: 24) {
                pageInfo { hasNextPage }
                media(type: ${"$"}type, isAdult: false, sort: POPULARITY_DESC, genre_in: ${"$"}genre, countryOfOrigin: ${"$"}country) {
                  id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl isAdult
                  startDate { year } title { romaji english native } genres description(asHtml: false)
                  coverImage { large extraLarge } bannerImage trailer { id site }
                  studios(isMain: true) { nodes { name } }
                }
              }
            }
        """.trimIndent()
        val vars = JSONObject().put("page", page).put("type", aniType)
        if (genre.isNotEmpty() && !genre.equals("All", true)) {
            if (genre.equals("Dark Fantasy", true)) {
                vars.put("genre", JSONArray().put("Fantasy").put("Horror"))
            } else {
                vars.put("genre", JSONArray().put(genre))
            }
        }
        if (country != null) vars.put("country", country)

        val root = postAniList(gql, vars)
        val pageObj = root?.optJSONObject("data")?.optJSONObject("Page")
        var hasMore = pageObj?.optJSONObject("pageInfo")?.optBoolean("hasNextPage", true) ?: true
        val raw = pageObj?.optJSONArray("media") ?: JSONArray()
        val items = JSONArray()
        for (i in 0 until raw.length()) items.put(mapAniListMedia(raw.optJSONObject(i) ?: continue))

        if (items.length() == 0) {
            val shikiKind = if (aniType == "MANGA") "mangas" else "animes"
            val shikiFallback = fetchShikimoriPopular(shikiKind, 20, page)
            if (shikiFallback.isNotEmpty()) {
                shikiFallback.forEach { items.put(it) }
                hasMore = shikiFallback.size >= 18
            } else {
                val jikanFallback = fetchJikanTop(if (aniType == "MANGA") "manga" else "anime", page)
                jikanFallback.forEach { items.put(it) }
                hasMore = jikanFallback.size >= 15
            }
        }

        return JSONObject().apply {
            put("type", aniType.lowercase(Locale.US))
            put("page", page)
            put("hasMore", hasMore)
            put("items", filterSfwJsonArray(items))
        }.toString()
    }

    // -------------------------------------------------------------------------
    // Universal Search (Worldwide Multi-Source + Search-Only 18+ Gate)
    // -------------------------------------------------------------------------
    private fun buildUniversalSearch(
        query: String,
        mode: String,
        typeFilter: String,
        includeAdult: Boolean,
        browse: Boolean
    ): String {
        if (query.length < 2) {
            if (browse) {
                val browseItems = ArrayList<JSONObject>()
                val wantManga = mode == "universal" || typeFilter in setOf("Manga", "Manhwa", "Manhua", "Comic")
                if (typeFilter !in setOf("Manga", "Manhwa", "Manhua", "Comic")) {
                    browseItems.addAll(fetchShikimoriPopular("animes", 16))
                }
                if (wantManga) {
                    browseItems.addAll(fetchShikimoriPopular("mangas", 16))
                }
                val filtered = JSONArray()
                val seenBrowse = HashSet<String>()
                for (it in browseItems) {
                    if (isAdultJsonItem(it)) continue
                    val mt = it.optString("mediaType", "Anime")
                    if (typeFilter != "All" && !mt.equals(typeFilter, true)) continue
                    val key = "${mt.lowercase(Locale.US)}:${cleanSankaTitle(it.optString("title")).lowercase(Locale.US)}"
                    if (seenBrowse.add(key)) filtered.put(it)
                }
                return JSONObject().apply {
                    put("mode", mode)
                    put("items", filtered)
                    put("adultGateSuggested", false)
                    put("hiddenAdultCount", 0)
                    put("sourcesQueried", JSONArray().put("Shikimori / MAL Worldwide"))
                }.toString()
            }
            return JSONObject().apply {
                put("mode", mode)
                put("items", JSONArray())
                put("adultGateSuggested", false)
                put("hiddenAdultCount", 0)
                put("sourcesQueried", JSONArray().put("soraka.tv Local Engine"))
            }.toString()
        }

        val itemsList = ArrayList<JSONObject>()
        val sources = ArrayList<String>()
        val wantManga = mode == "universal" || typeFilter in setOf("Manga", "Manhwa", "Manhua", "Comic")
        val wantAnime = typeFilter !in setOf("Manga", "Manhwa", "Manhua", "Comic")

        if (wantAnime) {
            // Oploverz Full-HD Live Anime search
            val opItems = searchOploverz(query)
            if (opItems.isNotEmpty()) {
                itemsList.addAll(opItems)
                sources.add("soraka.tv Full-HD")
            }

            // Sanka Otakudesu search (playable streams)
            val sankaRaw = httpGetString("$sankaBase/anime/search/${encodeUrl(query)}", 4500)
            val sankaArr = runCatching { JSONObject(sankaRaw ?: "{}").optJSONObject("data")?.optJSONArray("animeList") }.getOrNull()
            val sankaItems = ArrayList<JSONObject>()
            if (sankaArr != null) {
                for (i in 0 until min(10, sankaArr.length())) {
                    sankaItems.add(mapSankaCard(sankaArr.optJSONObject(i) ?: continue, "ongoing", i))
                }
                if (sankaItems.isNotEmpty()) {
                    enrichItemsWithAniListAndKitsu(sankaItems, "ANIME")
                    itemsList.addAll(sankaItems)
                    sources.add("Otakudesu / Sanka Live")
                }
            }

            // AniList Anime
            val aniAnime = searchAniList(query, "ANIME", 16, includeAdult)
            if (aniAnime.isNotEmpty()) {
                itemsList.addAll(aniAnime)
                sources.add("AniList Worldwide")
            }

            // Shikimori (Full MAL Worldwide Anime Catalog)
            val shikiAnime = queryShikimori(query, "animes", includeAdult)
            if (shikiAnime.isNotEmpty()) {
                itemsList.addAll(shikiAnime)
                sources.add("Shikimori / MAL Global Index")
            }

            // Kitsu Anime
            val kitsuAnime = queryKitsuCatalog(query, "anime", includeAdult)
            if (kitsuAnime.isNotEmpty()) {
                itemsList.addAll(kitsuAnime)
                sources.add("Kitsu Global Catalog")
            }
        }

        if (wantManga) {
            val wcItems = queryWeebCentralSearch(query)
            if (wcItems.isNotEmpty()) {
                itemsList.addAll(wcItems)
                sources.add("WeebCentral English HD")
            }
            val aniManga = searchAniList(query, "MANGA", 16, includeAdult)
            if (aniManga.isNotEmpty()) {
                itemsList.addAll(aniManga)
                if (!sources.contains("AniList Worldwide")) sources.add("AniList Worldwide")
            }
            val shikiManga = queryShikimori(query, "mangas", includeAdult)
            if (shikiManga.isNotEmpty()) {
                itemsList.addAll(shikiManga)
                if (!sources.contains("Shikimori / MAL Global Index")) sources.add("Shikimori / MAL Global Index")
            }
            val kitsuManga = queryKitsuCatalog(query, "manga", includeAdult)
            if (kitsuManga.isNotEmpty()) {
                itemsList.addAll(kitsuManga)
                if (!sources.contains("Kitsu Global Catalog")) sources.add("Kitsu Global Catalog")
            }
            val md = queryMangaDex(query, includeAdult)
            if (md.length() > 0) {
                for (i in 0 until md.length()) itemsList.add(md.getJSONObject(i))
                sources.add("MangaDex Worldwide")
            }
        }

        // Deduplicate & apply strict 18+ gate when includeAdult is false + filter fan-made Doujinshi parody spam
        val readingFormats = setOf("manga", "manhwa", "manhua", "comic")
        val wantReadingFilter = typeFilter.lowercase(Locale.US) in readingFormats
        val adultIntent = adultKeywordRegex.containsMatchIn(query)
        val userWantsDoujin = Regex("""\b(doujin|doujinshi|parody|fanfic|fan\s*comic)\b""", RegexOption.IGNORE_CASE).containsMatchIn(query)
        val doujinTitleRegex = Regex("""\(\s*doujinshi\s*\)|\bdoujinshi\b|\bfan[\s-]?comic\b""", RegexOption.IGNORE_CASE)
        val explicitParodyRegex = Regex("""\b(sex\s+hypnosis|spy\s*x\s*sex|futanari|netorare|ntr|ahegao|gangbang|incest|bukkake)\b""", RegexOption.IGNORE_CASE)
        val seen = HashSet<String>()
        val dedup = JSONArray()
        var hiddenAdultCount = 0
        for (it in itemsList) {
            val mt = it.optString("mediaType", "Anime")
            val mtLower = mt.lowercase(Locale.US)
            val itemTitle = it.optString("title")
            val titleMatchScore = scoreTitleMatch(query, itemTitle)
            val formatMatches = when {
                typeFilter == "All" -> true
                mt.equals(typeFilter, true) -> true
                wantReadingFilter && mtLower in readingFormats && titleMatchScore >= 65 -> true
                else -> false
            }
            if (!formatMatches) continue
            val isAdultItem = isAdultJsonItem(it)
            if (isAdultItem && !includeAdult) {
                hiddenAdultCount++
                continue
            }
            val genresArr = it.optJSONArray("genres")
            var hasDoujinGenre = false
            if (genresArr != null) {
                for (gi in 0 until genresArr.length()) {
                    if (genresArr.optString(gi).equals("Doujinshi", true)) {
                        hasDoujinGenre = true
                        break
                    }
                }
            }
            val isDoujinNoise = hasDoujinGenre || doujinTitleRegex.containsMatchIn(itemTitle) || explicitParodyRegex.containsMatchIn(itemTitle)
            if (isDoujinNoise && !userWantsDoujin && !(includeAdult && adultIntent)) {
                val exactMatch = titleMatchScore >= 96
                if (!exactMatch || !adultIntent) continue
            }
            val k = "${mtLower}:${cleanSankaTitle(itemTitle).lowercase(Locale.US)}"
            if (seen.add(k)) dedup.put(it)
        }

        val adultGateSuggested = !includeAdult && (hiddenAdultCount > 0 || adultIntent)

        val srcJson = JSONArray()
        if (sources.isNotEmpty()) sources.distinct().forEach { srcJson.put(it) }
        else srcJson.put("soraka.tv Worldwide Search")

        return JSONObject().apply {
            put("mode", mode)
            put("items", dedup)
            put("adultGateSuggested", adultGateSuggested)
            put("hiddenAdultCount", hiddenAdultCount)
            put("sourcesQueried", srcJson)
        }.toString()
    }

    // -------------------------------------------------------------------------
    // Sanka Detail & Episode Stream Resolution
    // -------------------------------------------------------------------------
    private fun inferProviderFromId(id: String): String {
        val low = id.lowercase(Locale.US)
        return when {
            low.startsWith("op-") -> "oploverz"
            low.startsWith("samehadaku-") -> "samehadaku"
            low.startsWith("donghua-") -> "donghua"
            low.startsWith("animestream-") -> "animestream"
            else -> "otakudesu"
        }
    }

    private fun fetchSankaDetail(provider: String, animeId: String): JSONObject? {
        if (animeId.isBlank()) return null
        if (provider == "oploverz") return fetchOploverzDetail(animeId)
        val cacheKey = "$provider:$animeId"
        val cached = sankaDetailCache[cacheKey]
        if (cached != null && System.currentTimeMillis() < cached.expiresAtMs) {
            return runCatching { JSONObject(cached.value) }.getOrNull()
        }

        val endpoint = when (provider) {
            "samehadaku" -> "$sankaBase/anime/samehadaku/anime/${encodeUrl(animeId)}"
            "donghua" -> "$sankaBase/anime/donghua/detail/${encodeUrl(animeId)}"
            else -> "$sankaBase/anime/anime/${encodeUrl(animeId)}"
        }
        val raw = httpGetString(endpoint, 6500) ?: return null
        val json = runCatching { JSONObject(raw) }.getOrNull() ?: return null
        val d = json.optJSONObject("data") ?: json
        val title = cleanSankaTitle(d.optString("title", animeId))
        val id = normalizeMediaId("sanka-$animeId")
        val rawPoster = d.optString("poster", "")
        val synopsis = buildString {
            val synObj = d.optJSONObject("synopsis")
            val paras = synObj?.optJSONArray("paragraphs")
            if (paras != null && paras.length() > 0) {
                for (i in 0 until paras.length()) append(paras.optString(i)).append(' ')
            } else {
                append("$title — stream all episodes on soraka.tv.")
            }
        }.trim()

        val epList = d.optJSONArray("episodeList") ?: JSONArray()
        val episodes = JSONArray()
        for (i in 0 until epList.length()) {
            val e = epList.optJSONObject(i) ?: continue
            val epNum = e.optInt("eps", i + 1)
            episodes.put(JSONObject().apply {
                put("number", epNum)
                put("title", cleanSankaTitle(e.optString("title", "Episode $epNum")))
                put("durationSeconds", 1440)
                put("synopsis", synopsis)
                put("stillUrl", rawPoster)
                put("introStartSeconds", 30)
                put("introEndSeconds", 105)
                put("sceneTheme", "kyoto-rain")
                put("sankaEpisodeId", e.optString("episodeId", ""))
                put("sankaProvider", provider)
                put("releasedAt", e.optString("date", ""))
            })
        }

        val item = JSONObject().apply {
            put("id", id)
            put("title", title)
            put("nativeTitle", d.optString("japanese", ""))
            put("mediaType", if (d.optString("type").equals("Movie", true)) "Movie" else "Anime")
            put("origin", "Japanese")
            put("year", 2026)
            put("status", if (d.optString("status").equals("Ongoing", true)) "Ongoing" else "Completed")
            put("studioOrAuthor", d.optString("studios", "Otakudesu / Sanka Feed"))
            put("rating", parseScore(d.optString("score", "8.3")))
            put("ratingCount", 880)
            put("popularity", 900)
            put("genres", extractGenres(d.optJSONArray("genreList")))
            put("synopsis", synopsis)
            put("coverUrl", rawPoster)
            put("bannerUrl", rawPoster)
            put("audioLanguages", JSONArray().put("Japanese").put("English").put("Bangla"))
            put("subtitleLanguages", JSONArray().put("English").put("Bangla"))
            put("resolutions", JSONArray().put("Auto").put("720p").put("480p").put("360p"))
            put("episodeCount", max(episodes.length(), d.optInt("episodes", 12)))
            put("chapterCount", 0)
            put("episodes", episodes)
            put("sourceLabel", "Otakudesu / Sanka Live")
            put("sankaAnimeId", animeId)
            put("sankaProvider", provider)
        }

        enrichItemsWithAniListAndKitsu(listOf(item), "ANIME")
        // Upgrade episode stills from enriched cover
        val bestStill = item.optString("coverUrl")
        if (!isBlockedSourceImageUrl(bestStill)) {
            for (i in 0 until episodes.length()) {
                val ep = episodes.getJSONObject(i)
                if (isBlockedSourceImageUrl(ep.optString("stillUrl"))) {
                    ep.put("stillUrl", bestStill)
                }
            }
        }

        sankaDetailCache[cacheKey] = CacheEntry(System.currentTimeMillis() + 15 * 60_000L, item.toString())
        return item
    }

    private fun searchOploverz(query: String): List<JSONObject> {
        val cleanQ = cleanSankaTitle(query)
        if (cleanQ.length < 2) return emptyList()
        val raw = httpGetString("https://wajik-anime-api.vercel.app/oploverz/search?q=${encodeUrl(cleanQ)}", 5500)
            ?: return emptyList()
        val arr = runCatching { JSONObject(raw).optJSONObject("data")?.optJSONArray("animeList") }.getOrNull()
            ?: return emptyList()
        val out = ArrayList<JSONObject>()
        for (i in 0 until min(10, arr.length())) {
            val e = arr.optJSONObject(i) ?: continue
            val slug = e.optString("slug").replace(Regex("[^a-zA-Z0-9_-]"), "")
            val title = cleanSankaTitle(e.optString("title"))
            if (slug.isEmpty() || title.isEmpty()) continue
            val poster = e.optString("poster")
            val cover = if (poster.startsWith("http")) "/api/image-proxy?url=${encodeUrl(poster)}&title=${encodeUrl(title)}" else ""
            out.add(JSONObject().apply {
                put("id", "op-$slug")
                put("title", title)
                put("mediaType", if (e.optString("type").contains("movie", true)) "Movie" else "Anime")
                put("origin", "Japanese")
                put("year", 2025)
                put("status", if (e.optString("status").contains("ongoing", true)) "Ongoing" else "Completed")
                put("studioOrAuthor", "soraka.tv Full-HD")
                put("rating", 8.6)
                put("ratingCount", 950)
                put("popularity", 940 - i)
                put("genres", JSONArray().put("Action").put("Adventure"))
                put("synopsis", "$title streaming in Full HD on soraka.tv.")
                put("coverUrl", cover)
                put("bannerUrl", cover)
                put("audioLanguages", JSONArray().put("Japanese"))
                put("subtitleLanguages", JSONArray().put("English").put("Bangla"))
                put("resolutions", JSONArray().put("Auto").put("1080p").put("720p").put("480p"))
                put("episodeCount", 12)
                put("chapterCount", 0)
                put("sourceLabel", "soraka.tv Full-HD")
                put("sankaAnimeId", slug)
                put("sankaProvider", "oploverz")
            })
        }
        return out
    }

    private fun fetchOploverzDetail(slug: String): JSONObject? {
        val cleanSlug = slug.replace(Regex("[^a-zA-Z0-9_-]"), "")
        if (cleanSlug.isEmpty()) return null
        val cacheKey = "oploverz:$cleanSlug"
        sankaDetailCache[cacheKey]?.let { hit ->
            if (System.currentTimeMillis() < hit.expiresAtMs) {
                return runCatching { JSONObject(hit.value) }.getOrNull()
            }
        }
        val raw = httpGetString("https://wajik-anime-api.vercel.app/oploverz/anime/${encodeUrl(cleanSlug)}", 6500)
            ?: return null
        val d = runCatching { JSONObject(raw).optJSONObject("data")?.optJSONObject("details") }.getOrNull()
            ?: return null
        val title = cleanSankaTitle(d.optString("title", cleanSlug))
        val poster = d.optString("poster")
        val cover = if (poster.startsWith("http")) "/api/image-proxy?url=${encodeUrl(poster)}&title=${encodeUrl(title)}" else ""
        val synObj = d.optJSONObject("synopsis")
        val synopsis = buildString {
            val plist = synObj?.optJSONArray("paragraphList")
            if (plist != null && plist.length() > 0) {
                for (i in 0 until plist.length()) append(plist.optString(i)).append(' ')
            } else {
                append("$title streaming in Full HD on soraka.tv.")
            }
        }.trim()
        val epArr = d.optJSONArray("episodeList") ?: JSONArray()
        val epPairs = ArrayList<Pair<Int, JSONObject>>()
        for (i in epArr.length() - 1 downTo 0) {
            val ep = epArr.optJSONObject(i) ?: continue
            val href = ep.optString("href")
            val epSlug = ep.optString("slug").ifEmpty {
                Regex("""/([^/]+)/?$""").find(href)?.groupValues?.getOrNull(1).orEmpty()
            }.replace(Regex("[^a-zA-Z0-9_-]"), "")
            if (epSlug.isEmpty()) continue
            val epNum = ep.optString("episode").replace(Regex("[^\\d]"), "").toIntOrNull() ?: (epArr.length() - i)
            epPairs.add(epNum to JSONObject().apply {
                put("number", epNum)
                put("title", cleanSankaTitle(ep.optString("title", "$title — Episode $epNum")))
                put("durationSeconds", 1440)
                put("synopsis", synopsis)
                put("stillUrl", cover)
                put("introStartSeconds", 0)
                put("introEndSeconds", 0)
                put("sceneTheme", "kyoto-rain")
                put("sankaEpisodeId", epSlug)
                put("sankaProvider", "oploverz")
                put("releasedAt", ep.optString("date", ""))
            })
        }
        if (epPairs.isEmpty()) return null
        val episodes = JSONArray()
        epPairs.sortedBy { it.first }.forEach { episodes.put(it.second) }

        val item = JSONObject().apply {
            put("id", "op-$cleanSlug")
            put("title", title)
            put("mediaType", if (d.optString("type").contains("movie", true)) "Movie" else "Anime")
            put("origin", "Japanese")
            put("year", Regex("\\d{4}").find(d.optString("releasedOn"))?.value?.toIntOrNull() ?: 2025)
            put("status", if (d.optString("status").contains("ongoing", true)) "Ongoing" else "Completed")
            put("studioOrAuthor", d.optString("studio", "soraka.tv Full-HD"))
            put("rating", parseScore(d.optString("rating", "8.6")))
            put("ratingCount", 1200)
            put("popularity", 960)
            put("genres", JSONArray().put("Action").put("Adventure"))
            put("synopsis", synopsis)
            put("coverUrl", cover)
            put("bannerUrl", cover)
            put("audioLanguages", JSONArray().put("Japanese"))
            put("subtitleLanguages", JSONArray().put("English").put("Bangla"))
            put("resolutions", JSONArray().put("Auto").put("1080p").put("720p").put("480p"))
            put("episodeCount", episodes.length())
            put("chapterCount", 0)
            put("episodes", episodes)
            put("sourceLabel", "soraka.tv Full-HD")
            put("sankaAnimeId", cleanSlug)
            put("sankaProvider", "oploverz")
        }
        sankaDetailCache[cacheKey] = CacheEntry(System.currentTimeMillis() + 15 * 60_000L, item.toString())
        return item
    }

    private fun resolveOploverzEpisodeStream(episodeId: String): String? {
        val cleanSlug = episodeId.replace(Regex("[^a-zA-Z0-9_-]"), "")
        if (cleanSlug.isEmpty()) return null
        val cacheKey = "oploverz:$cleanSlug"
        streamCache[cacheKey]?.let { hit ->
            if (System.currentTimeMillis() < hit.expiresAtMs) return hit.value
        }
        val raw = httpGetString("https://wajik-anime-api.vercel.app/oploverz/episode/${encodeUrl(cleanSlug)}", 6500)
            ?: return null
        val d = runCatching { JSONObject(raw).optJSONObject("data")?.optJSONObject("details") }.getOrNull()
            ?: return null

        var defaultUrl = ""
        var streamKind = "iframe"
        var activeLabel = "1080p · HD Direct"
        val qualities = JSONArray()

        // Prefer 1080p -> 720p -> 480p direct Pixeldrain MP4 download links first
        val dlGroups = d.optJSONArray("download")
        val preferredQualities = listOf("1080p", "720p", "480p", "360p")
        val qualityMap = LinkedHashMap<String, JSONArray>()
        if (dlGroups != null) {
            for (gi in 0 until dlGroups.length()) {
                val g = dlGroups.optJSONObject(gi) ?: continue
                val formatTitle = g.optString("title", "").lowercase(Locale.US)
                if (formatTitle.contains("mkv")) continue // MP4 is natively playable in Android WebView
                val qList = g.optJSONArray("qualityList") ?: continue
                for (qi in 0 until qList.length()) {
                    val qObj = qList.optJSONObject(qi) ?: continue
                    val qTitle = qObj.optString("title", "720p")
                    val uList = qObj.optJSONArray("urlList") ?: continue
                    val srvArr = qualityMap.getOrPut(qTitle) { JSONArray() }
                    for (ui in 0 until uList.length()) {
                        val uObj = uList.optJSONObject(ui) ?: continue
                        val uUrl = uObj.optString("url")
                        val pdMatch = Regex("""pixeldrain\.com/u/([a-zA-Z0-9_-]+)""", RegexOption.IGNORE_CASE).find(uUrl)
                        if (pdMatch != null) {
                            val directMp4 = "https://pixeldrain.com/api/file/${pdMatch.groupValues[1]}"
                            val proxied = buildProxiedVideoUrl(directMp4, uUrl)
                            srvArr.put(JSONObject().put("title", "HD Direct").put("serverId", "direct:$directMp4"))
                            if (defaultUrl.isEmpty() || preferredQualities.indexOfFirst { qTitle.contains(it, true) } in 0..1) {
                                if (defaultUrl.isEmpty() || qTitle.contains("1080", true)) {
                                    defaultUrl = proxied
                                    streamKind = "video"
                                    activeLabel = "$qTitle · HD Direct"
                                }
                            }
                        }
                    }
                }
            }
        }
        // Reject broken Blogger video.g iframes unless a real direct video stream is extracted
        val rawStreamingUrl = normalizeStreamUrl(d.optString("streamingUrl"))
        if (defaultUrl.isEmpty() && rawStreamingUrl.isNotEmpty() && !isBloggerVideoEmbedUrl(rawStreamingUrl)) {
            val kind = classifyStreamUrl(rawStreamingUrl)
            if (kind == "video" || kind == "iframe") {
                defaultUrl = if (kind == "video") buildProxiedVideoUrl(rawStreamingUrl) else rawStreamingUrl
                streamKind = kind
                activeLabel = if (kind == "video") "720p · HD Direct" else "720p · Mirror"
            }
        }
        qualityMap.forEach { (qt, arr) ->
            if (arr.length() > 0) {
                qualities.put(JSONObject().put("title", qt).put("serverList", arr))
            }
        }
        val res = JSONObject().apply {
            put("title", cleanSankaTitle(d.optString("title", cleanSlug)))
            put("animeId", d.optString("seriesSlug", ""))
            put("defaultStreamingUrl", defaultUrl)
            put("streamEmbeddable", defaultUrl.isNotEmpty())
            put("streamKind", if (streamKind == "video") "video" else "iframe")
            put("activeServerLabel", activeLabel)
            put("qualities", qualities)
            put("prevEpisode", JSONObject.NULL)
            put("nextEpisode", JSONObject.NULL)
        }.toString()
        if (defaultUrl.isNotEmpty()) {
            streamCache[cacheKey] = CacheEntry(System.currentTimeMillis() + 10 * 60_000L, res)
        }
        return res
    }

    private fun isBloggerVideoEmbedUrl(url: String): Boolean {
        val low = url.lowercase(Locale.US)
        return low.contains("blogger.com/video.g") || low.contains("www.blogger.com/video")
    }

    private fun expandTitleVariants(primaryTitle: String, aliases: List<String> = emptyList()): List<String> {
        val seen = LinkedHashSet<String>()
        fun addCleaned(raw: String) {
            val t = cleanSankaTitle(raw).trim()
            if (t.length < 2) return
            if (!t.any { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' }) return
            seen.add(t)
            val stripped = t
                .replace(Regex("""\s*[:\-–—]\s+.+$"""), "")
                .replace(Regex("""\s*\([^)]*\)\s*$"""), "")
                .trim()
            if (stripped.length >= 3 && stripped != t) {
                seen.add(stripped)
            }
        }
        addCleaned(primaryTitle)
        for (a in aliases) addCleaned(a)
        return seen.toList().sortedBy { it.length }.take(10)
    }

    private fun resolveOfficialTitleVariants(title: String, mediaType: String): List<String> {
        val base = expandTitleVariants(title)
        val aniAliases = ArrayList<String>()
        val hits = searchAniList(cleanSankaTitle(title), mediaType, 3, false)
        for (h in hits) {
            val t = h.optString("title")
            if (t.isNotBlank()) aniAliases.add(t)
            val alt = h.optJSONArray("aliases")
            if (alt != null) {
                for (i in 0 until alt.length()) {
                    val s = alt.optString(i)
                    if (s.isNotBlank()) aniAliases.add(s)
                }
            }
        }
        return expandTitleVariants(title, base + aniAliases)
    }

    private fun scoreAgainstVariants(variants: List<String>, candidateTitle: String): Int {
        val cand = cleanSankaTitle(candidateTitle)
        val candStripped = cand.replace(Regex("""\s*[:\-–—]\s+.+$"""), "").trim()
        var best = 0
        for (v in variants) {
            val s1 = scoreTitleMatch(v, cand)
            if (s1 > best) best = s1
            if (candStripped.length >= 3 && candStripped != cand) {
                val s2 = scoreTitleMatch(v, candStripped)
                if (s2 > best) best = s2
            }
        }
        return best
    }

    private val uncensoredBonusRegex = Regex("""\b(uncensored|no[\s-]*sensor|unrated|at-?x|bd[\s-]*rip|bd|blu-?ray)\b""", RegexOption.IGNORE_CASE)

    private fun resolveAnimeByTitle(title: String, includeAdult: Boolean = false): JSONObject? {
        if (title.isBlank()) return null
        val baseVariants = resolveOfficialTitleVariants(title, "ANIME")
        val variants = if (includeAdult) {
            listOf("${cleanSankaTitle(title)} uncensored") + baseVariants
        } else {
            baseVariants
        }
        // 1. Try Oploverz Full-HD first across all canonical Romaji/English variants
        var bestOpSlug = ""
        var bestOpScore = 0
        for (qTitle in variants.take(6)) {
            val opList = searchOploverz(qTitle)
            for (item in opList) {
                val candTitle = item.optString("title")
                val uncensoredBonus = if (includeAdult && uncensoredBonusRegex.containsMatchIn(candTitle)) 25 else 0
                val sc = scoreAgainstVariants(variants, candTitle) + uncensoredBonus
                if (sc > bestOpScore) {
                    bestOpScore = sc
                    bestOpSlug = item.optString("sankaAnimeId")
                }
            }
            if (bestOpScore >= 100) break
        }
        if (bestOpScore >= 58 && bestOpSlug.isNotEmpty()) {
            fetchOploverzDetail(bestOpSlug)?.let { return it }
        }
        // 2. Fallback to Sanka / Otakudesu across all variants
        var bestId = ""
        var bestScore = 0
        for (qTitle in variants.take(6)) {
            val sankaRaw = httpGetString("$sankaBase/anime/search/${encodeUrl(qTitle)}", 5000)
            val list = runCatching { JSONObject(sankaRaw ?: "{}").optJSONObject("data")?.optJSONArray("animeList") }.getOrNull()
            if (list != null && list.length() > 0) {
                for (i in 0 until list.length()) {
                    val e = list.optJSONObject(i) ?: continue
                    val rawTitle = e.optString("title")
                    val uncensoredBonus = if (includeAdult && uncensoredBonusRegex.containsMatchIn(rawTitle)) 25 else 0
                    val sc = scoreAgainstVariants(variants, cleanSankaTitle(rawTitle)) + uncensoredBonus
                    if (sc > bestScore) {
                        bestScore = sc
                        bestId = e.optString("animeId")
                    }
                }
            }
            if (bestScore >= 100) break
        }
        if (bestScore >= 58 && bestId.isNotEmpty()) {
            return fetchSankaDetail("otakudesu", bestId)
        }
        return null
    }

    private fun resolveEpisodeStream(provider: String, episodeId: String): String? {
        if (episodeId.isBlank()) return null
        if (provider == "oploverz") return resolveOploverzEpisodeStream(episodeId)
        val cacheKey = "$provider:$episodeId"
        val cached = streamCache[cacheKey]
        if (cached != null && System.currentTimeMillis() < cached.expiresAtMs) return cached.value

        val endpoint = when (provider) {
            "samehadaku" -> "$sankaBase/anime/samehadaku/episode/${encodeUrl(episodeId)}"
            "donghua" -> "$sankaBase/anime/donghua/episode/${encodeUrl(episodeId)}"
            else -> "$sankaBase/anime/episode/${encodeUrl(episodeId)}"
        }
        val raw = httpGetString(endpoint, 6500) ?: return null
        val d = runCatching { JSONObject(raw).optJSONObject("data") }.getOrNull() ?: return null

        val qualities = d.optJSONObject("server")?.optJSONArray("qualities") ?: JSONArray()
        var defaultUrl = normalizeStreamUrl(d.optString("defaultStreamingUrl", ""))
        var streamKind = classifyStreamUrl(defaultUrl)
        var activeLabel = "Default"

        // Try top quality server URLs to find an embeddable or direct MP4/HLS stream
        outer@ for (qi in qualities.length() - 1 downTo 0) {
            val qObj = qualities.optJSONObject(qi) ?: continue
            val servers = qObj.optJSONArray("serverList") ?: continue
            for (si in 0 until servers.length()) {
                val srv = servers.optJSONObject(si) ?: continue
                val srvTitle = srv.optString("title", "")
                val srvId = srv.optString("serverId", "")
                if (srvId.isEmpty() || Regex("odcdn|odstream|ondesu", RegexOption.IGNORE_CASE).containsMatchIn(srvTitle)) {
                    continue
                }
                val resolved = resolveSankaServerUrlRaw(srvId, provider)
                if (resolved.isNotEmpty()) {
                    val kind = classifyStreamUrl(resolved)
                    if (kind == "video") {
                        defaultUrl = buildProxiedVideoUrl(resolved)
                        streamKind = "video"
                        activeLabel = "${qObj.optString("title")} · $srvTitle"
                        break@outer
                    } else if (kind == "iframe" && defaultUrl.isEmpty()) {
                        defaultUrl = resolved
                        streamKind = "iframe"
                        activeLabel = "${qObj.optString("title")} · $srvTitle"
                    }
                }
            }
        }

        if (streamKind == "video" && !defaultUrl.startsWith("/api/video-proxy")) {
            defaultUrl = buildProxiedVideoUrl(defaultUrl)
        }

        val res = JSONObject().apply {
            put("title", cleanSankaTitle(d.optString("title", episodeId)))
            put("animeId", d.optString("animeId", ""))
            put("defaultStreamingUrl", defaultUrl)
            put("streamEmbeddable", defaultUrl.isNotEmpty())
            put("streamKind", if (streamKind == "video") "video" else "iframe")
            put("activeServerLabel", activeLabel)
            put("qualities", qualities)
            put("prevEpisode", d.opt("prevEpisode") ?: JSONObject.NULL)
            put("nextEpisode", d.opt("nextEpisode") ?: JSONObject.NULL)
        }.toString()

        if (defaultUrl.isNotEmpty()) {
            streamCache[cacheKey] = CacheEntry(System.currentTimeMillis() + 10 * 60_000L, res)
        }
        return res
    }

    private fun resolveStreamByTitle(title: String, epNum: Int, mediaType: String, includeAdult: Boolean = false): String {
        val empty = """{"found":false,"defaultStreamingUrl":"","streamEmbeddable":false,"qualities":[]}"""
        if (title.isBlank()) return empty
        val detail = resolveAnimeByTitle(title, includeAdult) ?: return empty
        val eps = detail.optJSONArray("episodes") ?: return empty
        for (i in 0 until eps.length()) {
            val e = eps.optJSONObject(i) ?: continue
            if (e.optInt("number") == epNum && e.optString("sankaEpisodeId").isNotEmpty()) {
                val streamStr = resolveEpisodeStream(
                    e.optString("sankaProvider", "otakudesu"),
                    e.optString("sankaEpisodeId")
                ) ?: continue
                val obj = runCatching { JSONObject(streamStr) }.getOrNull() ?: continue
                if (obj.optString("defaultStreamingUrl").isNotEmpty()) {
                    obj.put("found", true)
                    obj.put("provider", e.optString("sankaProvider", "otakudesu"))
                    obj.put("episodeId", e.optString("sankaEpisodeId"))
                    return obj.toString()
                }
            }
        }
        return empty
    }

    private fun resolveGlobalAudioTracksJson(title: String, epNum: Int, mediaType: String): String {
        val dubTracks = JSONArray()
        if (title.isBlank()) return JSONObject().put("dubTracks", dubTracks).toString()
        val clean = cleanSankaTitle(title)
        for (liveBase in getLiveSyncBases()) {
            val liveRaw = httpGetString(
                "$liveBase/api/stream/audio-tracks?title=${encodeUrl(clean)}&ep=$epNum&mediaType=${encodeUrl(mediaType)}",
                5500
            )
            if (!liveRaw.isNullOrBlank()) {
                val parsed = runCatching { JSONObject(liveRaw) }.getOrNull()
                val arr = parsed?.optJSONArray("dubTracks") ?: parsed?.optJSONArray("tracks")
                if (arr != null && arr.length() > 0) {
                    return JSONObject().put("dubTracks", arr).toString()
                }
            }
        }
        return JSONObject().put("dubTracks", dubTracks).toString()
    }

    private fun resolveSankaServerUrlRaw(serverId: String, provider: String): String {
        val basePath = if (provider == "samehadaku") "$sankaBase/anime/samehadaku/server" else "$sankaBase/anime/server"
        val raw = httpGetString("$basePath/${encodeUrl(serverId)}", 4500) ?: return ""
        val url = runCatching { JSONObject(raw).optJSONObject("data")?.optString("url", "") }.getOrNull().orEmpty()
        return normalizeStreamUrl(url)
    }

    private fun resolveServerUrlJson(serverId: String, provider: String): String {
        if (serverId.startsWith("direct:")) {
            val rawUrl = normalizeStreamUrl(serverId.removePrefix("direct:"))
            return JSONObject().apply {
                put("url", if (rawUrl.isNotEmpty()) buildProxiedVideoUrl(rawUrl) else "")
                put("embeddable", rawUrl.isNotEmpty())
                put("streamKind", "video")
            }.toString()
        }
        val url = if (serverId.startsWith("url:")) {
            normalizeStreamUrl(serverId.removePrefix("url:"))
        } else {
            resolveSankaServerUrlRaw(serverId, provider)
        }
        val kind = classifyStreamUrl(url)
        val finalUrl = if (kind == "video") buildProxiedVideoUrl(url) else url
        return JSONObject().apply {
            put("url", finalUrl)
            put("embeddable", url.isNotEmpty() && kind != "blocked")
            put("streamKind", if (kind == "video") "video" else "iframe")
        }.toString()
    }

    // -------------------------------------------------------------------------
    // YouTube Full Episode / Trailer / Music / Linked Manga
    // -------------------------------------------------------------------------
    private fun searchYoutubeAnimeEpisode(title: String, ep: Int): String {
        val clean = cleanSankaTitle(title)
        if (clean.isBlank()) return """{"youtubeVideoId":"","videoTitle":"","alternateVideoIds":[]}"""
        val html = httpGetString(
            "https://www.youtube.com/results?search_query=${encodeUrl("$clean episode $ep full")}",
            4000
        ).orEmpty()
        val ids = extractYoutubeIdsFromHtml(html)
        val first = ids.firstOrNull().orEmpty()
        val alts = JSONArray()
        for (id in ids.drop(1).take(3)) alts.put(id)
        return JSONObject().apply {
            put("youtubeVideoId", first)
            put("videoTitle", if (first.isNotEmpty()) "$clean · Episode $ep" else "")
            put("alternateVideoIds", alts)
        }.toString()
    }

    private fun searchYoutubeTrailer(title: String): String {
        val clean = cleanSankaTitle(title)
        if (clean.isBlank()) return """{"youtubeVideoId":""}"""
        val html = httpGetString(
            "https://www.youtube.com/results?search_query=${encodeUrl("$clean official anime trailer")}",
            4000
        ).orEmpty()
        val first = extractYoutubeIdsFromHtml(html).firstOrNull().orEmpty()
        return JSONObject().put("youtubeVideoId", first).toString()
    }

    private fun extractYoutubeIdsFromHtml(html: String): List<String> {
        val regex = Regex(""""videoId":"([a-zA-Z0-9_-]{11})"""")
        return regex.findAll(html).map { it.groupValues[1] }.distinct().take(6).toList()
    }

    private fun fetchAnimeMusic(title: String): String {
        val clean = cleanSankaTitle(title)
        val tracks = JSONArray()
        val raw = httpGetString(
            "https://itunes.apple.com/search?term=${encodeUrl("$clean anime theme")}&entity=song&limit=6",
            4000
        )
        val arr = runCatching { JSONObject(raw ?: "{}").optJSONArray("results") }.getOrNull()
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val r = arr.optJSONObject(i) ?: continue
                tracks.put(JSONObject().apply {
                    put("title", r.optString("trackName", "Theme Track"))
                    put("artist", r.optString("artistName", "Artist"))
                    put("previewUrl", r.optString("previewUrl", ""))
                    put("artworkUrl", r.optString("artworkUrl100", ""))
                })
            }
        }
        return JSONObject().apply {
            put("openings", JSONArray())
            put("endings", JSONArray())
            put("tracks", tracks)
        }.toString()
    }

    private fun fetchLinkedManga(title: String): String {
        val clean = cleanSankaTitle(title)
        val list = searchAniList(clean, "MANGA", 3)
        return JSONObject().put("manga", list.firstOrNull() ?: JSONObject.NULL).toString()
    }

    // -------------------------------------------------------------------------
    // Verified AniSkip v2 Timestamps (Exact OP / Recap / ED — zero fake popups)
    // -------------------------------------------------------------------------
    private fun fetchAniSkipTimesJson(malIdInput: Int, title: String, episode: Int, duration: Int): String {
        val empty = """{"found":false,"source":"none","intro":null,"outro":null,"recap":null}"""
        var malId = malIdInput
        if (malId <= 0 && title.isNotBlank()) {
            val ani = searchAniList(cleanSankaTitle(title), "ANIME", 3, false)
            for (cand in ani) {
                val idMal = cand.optInt("malId", 0)
                if (idMal > 0) {
                    malId = idMal
                    break
                }
            }
        }
        if (malId <= 0) return empty
        val raw = httpGetString(
            "https://api.aniskip.com/v2/skip-times/$malId/$episode?types[]=op&types[]=ed&types[]=recap&episodeLength=$duration",
            4500
        ) ?: return empty
        val results = runCatching { JSONObject(raw).optJSONArray("results") }.getOrNull() ?: return empty
        var intro: JSONObject? = null
        var outro: JSONObject? = null
        var recap: JSONObject? = null
        for (i in 0 until results.length()) {
            val entry = results.optJSONObject(i) ?: continue
            val type = entry.optString("skipType").lowercase(Locale.US)
            val iv = entry.optJSONObject("interval") ?: continue
            val st = iv.optDouble("startTime", -1.0)
            val en = iv.optDouble("endTime", -1.0)
            if (st < 0 || en <= st + 8 || en - st > 360) continue
            val seg = JSONObject().put("start", Math.round(st * 10.0) / 10.0).put("end", Math.round(en * 10.0) / 10.0)
            when {
                (type == "op" || type == "mixed-op") && intro == null -> intro = seg
                (type == "ed" || type == "mixed-ed") && outro == null -> outro = seg
                type == "recap" && recap == null -> recap = seg
            }
        }
        val found = intro != null || outro != null || recap != null
        return JSONObject().apply {
            put("found", found)
            put("source", if (found) "aniskip" else "none")
            put("malId", malId)
            put("intro", intro ?: JSONObject.NULL)
            put("outro", outro ?: JSONObject.NULL)
            put("recap", recap ?: JSONObject.NULL)
        }.toString()
    }

    // -------------------------------------------------------------------------
    // WeebCentral English Full-HD + MangaDex Original HD Chapters & Pages
    // -------------------------------------------------------------------------
    private fun queryWeebCentralSearch(query: String): List<JSONObject> {
        val cleanQ = query.trim()
        if (cleanQ.length < 2) return emptyList()
        val html = httpGetString(
            "https://weebcentral.com/search/data?text=${encodeUrl(cleanQ)}&sort=Best+Match&order=Descending&official=Any&anime=Any&adult=Any&display_mode=Full+Display",
            5500
        ) ?: return emptyList()
        val out = ArrayList<JSONObject>()
        val seen = HashSet<String>()
        val regex = Regex("""href=["']https?://weebcentral\.com/series/([A-Z0-9]+)/([^"']+)["']""", RegexOption.IGNORE_CASE)
        for (m in regex.findAll(html)) {
            val sid = m.groupValues[1]
            val slug = m.groupValues[2]
            if (!seen.add(sid)) continue
            val title = slug.replace('-', ' ').trim()
            if (title.isEmpty()) continue
            val cover = "/api/image-proxy?url=${encodeUrl("https://temp.compsci88.com/cover/normal/$sid.webp")}&title=${encodeUrl(title)}"
            out.add(JSONObject().apply {
                put("id", "wc-$sid")
                put("title", title)
                put("mediaType", "Manga")
                put("origin", "Japanese")
                put("year", 2024)
                put("status", "Ongoing")
                put("studioOrAuthor", "WeebCentral English HD")
                put("rating", 8.8)
                put("ratingCount", 1200)
                put("popularity", 930 - out.size)
                put("genres", JSONArray().put("Action").put("Fantasy"))
                put("synopsis", "$title — Official English Full-HD edition on soraka.tv.")
                put("coverUrl", cover)
                put("bannerUrl", cover)
                put("audioLanguages", JSONArray())
                put("subtitleLanguages", JSONArray().put("English"))
                put("resolutions", JSONArray().put("1080p"))
                put("episodeCount", 0)
                put("chapterCount", 100)
                put("sourceLabel", "WeebCentral English HD")
            })
            if (out.size >= 8) break
        }
        return out
    }

    private fun fetchWeebCentralChapters(seriesIdInput: String, titleHint: String): JSONArray {
        var seriesId = if (seriesIdInput.startsWith("wc-")) seriesIdInput.removePrefix("wc-") else ""
        if (seriesId.isEmpty() && titleHint.isNotBlank()) {
            val variants = resolveOfficialTitleVariants(titleHint, "MANGA")
            var bestScore = 0
            for (qTitle in variants.take(5)) {
                val hits = queryWeebCentralSearch(qTitle)
                for (h in hits) {
                    val sc = scoreAgainstVariants(variants, h.optString("title"))
                    if (sc > bestScore) {
                        bestScore = sc
                        seriesId = h.optString("id").removePrefix("wc-")
                    }
                }
                if (bestScore >= 85) break
            }
            if (bestScore < 55) seriesId = ""
        }
        if (seriesId.isEmpty()) return JSONArray()
        val html = httpGetString("https://weebcentral.com/series/${encodeUrl(seriesId)}/full-chapter-list", 6500)
            ?: return JSONArray()
        val list = ArrayList<Pair<Double, JSONObject>>()
        val seen = HashSet<String>()
        val anchorRegex = Regex("""href=["']https?://weebcentral\.com/chapters/([A-Z0-9]+)["'][^>]*>([\s\S]{0,600}?)</a>""", RegexOption.IGNORE_CASE)
        for (m in anchorRegex.findAll(html)) {
            val chId = m.groupValues[1]
            if (!seen.add(chId)) continue
            val innerText = m.groupValues[2].replace(Regex("<[^>]+>"), " ").replace(Regex("\\s+"), " ").trim()
            val numMatch = Regex("""(?:Chapter|Episode|Round|Ch\.?|Ep\.?)\s*(\d+(?:\.\d+)?)""", RegexOption.IGNORE_CASE).find(innerText)
            val chNum = numMatch?.groupValues?.getOrNull(1)?.toDoubleOrNull() ?: (list.size + 1).toDouble()
            val label = numMatch?.value ?: "Chapter ${chNum.toInt()}"
            list.add(chNum to JSONObject().apply {
                put("id", "wc-$seriesId-${chNum}")
                put("number", chNum)
                put("title", label)
                put("pageCount", 25)
                put("language", "English (WeebCentral HD)")
                put("releasedAt", "2025-01-01")
                put("externalChapterId", "wc:$chId")
            })
        }
        val out = JSONArray()
        list.sortedBy { it.first }.forEach { out.put(it.second) }
        return out
    }

    private fun fetchComickChapters(id: String, titleHint: String): JSONArray {
        var slug = if (id.startsWith("ck-")) id.removePrefix("ck-").replace(Regex("[^a-zA-Z0-9_-]"), "") else ""
        if (slug.isEmpty() && titleHint.isNotBlank()) {
            val variants = resolveOfficialTitleVariants(titleHint, "MANGA")
            var bestScore = 0
            for (qTitle in variants.take(3)) {
                val raw = httpGetString("https://comick.live/api/search?q=${encodeUrl(qTitle)}&limit=10", 4500) ?: continue
                val rows = runCatching {
                    val obj = JSONObject(raw)
                    obj.optJSONArray("data")
                }.getOrElse { runCatching { JSONArray(raw) }.getOrNull() } ?: continue
                for (i in 0 until rows.length()) {
                    val r = rows.optJSONObject(i) ?: continue
                    val rTitle = r.optString("title")
                    val rSlug = r.optString("slug")
                    if (rTitle.isBlank() || rSlug.isBlank()) continue
                    val sc = scoreAgainstVariants(variants, rTitle)
                    if (sc > bestScore && sc >= 62) {
                        bestScore = sc
                        slug = rSlug
                    }
                }
                if (bestScore >= 85) break
            }
        }
        if (slug.isEmpty()) return JSONArray()
        val chRaw = httpGetString("https://comick.live/api/comics/${encodeUrl(slug)}/chapter-list?lang=en&limit=400", 6000)
            ?: return JSONArray()
        val rawArr = runCatching {
            val obj = JSONObject(chRaw)
            obj.optJSONArray("data") ?: obj.optJSONArray("chapters")
        }.getOrElse { runCatching { JSONArray(chRaw) }.getOrNull() } ?: return JSONArray()

        val list = ArrayList<Pair<Double, JSONObject>>()
        val seen = HashSet<Double>()
        for (i in 0 until rawArr.length()) {
            val ch = rawArr.optJSONObject(i) ?: continue
            val hid = ch.optString("hid")
            val chStr = ch.optString("chap", "${i + 1}")
            val chNum = chStr.toDoubleOrNull() ?: continue
            if (hid.isBlank() || !seen.add(chNum)) continue
            val chTitle = ch.optString("title", "").let { if (it.isNotBlank()) "Chapter $chStr: $it" else "Chapter $chStr" }
            list.add(chNum to JSONObject().apply {
                put("id", "ck-$slug-ck-$chNum")
                put("number", chNum)
                put("title", chTitle)
                put("pageCount", max(1, ch.optInt("images_count", 22)))
                put("language", "English (ComicK HD)")
                put("releasedAt", ch.optString("created_at", "2026-01-01").take(10))
                put("externalChapterId", "ck:$slug:$hid:$chStr")
            })
        }
        val out = JSONArray()
        list.sortedBy { it.first }.forEach { out.put(it.second) }
        return out
    }

    private fun fetchComickPages(ckSlug: String, ckHid: String, ckChap: String): JSONArray {
        val pages = JSONArray()
        if (ckSlug.isBlank() || ckHid.isBlank()) return pages
        val readerUrl = "https://comick.live/comic/${encodeUrl(ckSlug)}/${encodeUrl(ckHid)}-chapter-${encodeUrl(ckChap)}-en"
        val html = httpGetString(readerUrl, 6500) ?: return pages
        val scriptMatch = Regex("""<script\b[^>]*id=['"]?chapter-data['"]?[^>]*>([\s\S]*?)</script>""", RegexOption.IGNORE_CASE).find(html)
        val arrJson: JSONArray? = scriptMatch?.groupValues?.getOrNull(1)?.let { body ->
            runCatching {
                val obj = JSONObject(body)
                obj.optJSONArray("images") ?: obj.optJSONObject("chapter")?.optJSONArray("images")
            }.getOrNull()
        } ?: Regex(""""images"\s*:\s*(\[\s*\{[\s\S]*?\}\s*\])""", RegexOption.IGNORE_CASE).find(html)?.groupValues?.getOrNull(1)?.let { arrStr ->
            runCatching { JSONArray(arrStr.replace("\\/", "/")) }.getOrNull()
        }
        if (arrJson != null) {
            for (i in 0 until min(140, arrJson.length())) {
                val entry = arrJson.opt(i)
                val imgUrl = when (entry) {
                    is String -> entry
                    is JSONObject -> entry.optString("url").ifEmpty {
                        entry.optString("b2key").let { k -> if (k.isNotEmpty()) "https://meo.comick.pictures/$k" else "" }
                    }
                    else -> ""
                }.replace("\\/", "/").trim()
                if (imgUrl.startsWith("http")) {
                    pages.put("/api/manga/image?url=${encodeUrl(imgUrl)}")
                }
            }
        }
        return pages
    }

    private fun fetchMangaChapters(id: String, titleHint: String, requestedSource: String, includeAdult: Boolean = false): String {
        val wcChapters = if (requestedSource == "auto" || requestedSource == "weebcentral") {
            fetchWeebCentralChapters(id, titleHint)
        } else JSONArray()

        val ckChapters = if (requestedSource == "auto" || requestedSource == "comick") {
            fetchComickChapters(id, titleHint)
        } else JSONArray()

        val mdChapters = JSONArray()
        var mdId = if (id.startsWith("md-")) id.removePrefix("md-") else ""
        if (mdId.isEmpty() && titleHint.isNotEmpty() && (requestedSource == "mangadex" || (wcChapters.length() == 0 && ckChapters.length() == 0))) {
            val ratingParams = if (includeAdult) {
                "contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic"
            } else {
                "contentRating[]=safe&contentRating[]=suggestive"
            }
            val variants = resolveOfficialTitleVariants(titleHint, "MANGA")
            for (qTitle in variants.take(4)) {
                val raw = httpGetString(
                    "https://api.mangadex.org/manga?title=${encodeUrl(qTitle)}&limit=5&$ratingParams",
                    4500
                )
                val hits = runCatching { JSONObject(raw ?: "{}").optJSONArray("data") }.getOrNull()
                if (hits != null && hits.length() > 0) {
                    mdId = hits.optJSONObject(0)?.optString("id").orEmpty()
                    if (mdId.isNotEmpty()) break
                }
            }
        }

        if (mdId.isNotEmpty() && requestedSource != "komiku" && (requestedSource == "mangadex" || (wcChapters.length() == 0 && ckChapters.length() == 0))) {
            val feedRaw = httpGetString(
                "https://api.mangadex.org/manga/${encodeUrl(mdId)}/feed?translatedLanguage[]=en&order[chapter]=asc&limit=100",
                5000
            )
            val list = runCatching { JSONObject(feedRaw ?: "{}").optJSONArray("data") }.getOrNull()
            if (list != null) {
                for (i in 0 until list.length()) {
                    val ch = list.optJSONObject(i) ?: continue
                    val attrs = ch.optJSONObject("attributes") ?: continue
                    if (attrs.optString("externalUrl").isNotEmpty()) continue
                    val pages = attrs.optInt("pages", 0)
                    if (pages <= 0) continue
                    val chStr = attrs.optString("chapter", "${i + 1}")
                    val chNum = chStr.toDoubleOrNull() ?: (i + 1).toDouble()
                    mdChapters.put(JSONObject().apply {
                        put("id", "$id-md-${i + 1}")
                        put("number", chNum)
                        put("title", "Chapter $chStr${attrs.optString("title").let { if (it.isNotEmpty()) ": $it" else "" }}")
                        put("pageCount", pages)
                        put("language", "English (MangaDex HD)")
                        put("releasedAt", attrs.optString("publishAt", "2026-01-01").take(10))
                        put("externalChapterId", ch.optString("id"))
                    })
                }
            }
        }

        val chosen = when {
            requestedSource == "comick" && ckChapters.length() > 0 -> ckChapters
            requestedSource == "mangadex" && mdChapters.length() > 0 -> mdChapters
            wcChapters.length() > 0 -> wcChapters
            ckChapters.length() > 0 -> ckChapters
            else -> mdChapters
        }
        val activeSource = when {
            chosen === wcChapters && wcChapters.length() > 0 -> "weebcentral"
            chosen === ckChapters && ckChapters.length() > 0 -> "comick"
            mdChapters.length() > 0 -> "mangadex"
            else -> "unavailable"
        }

        val avail = JSONArray()
            .put(JSONObject().put("id", "weebcentral").put("label", "English HD (WeebCentral)").put("available", wcChapters.length() > 0))
            .put(JSONObject().put("id", "comick").put("label", "English HD (ComicK)").put("available", ckChapters.length() > 0))
            .put(JSONObject().put("id", "mangadex").put("label", "English Original HD (MangaDex)").put("available", mdChapters.length() > 0))

        return JSONObject().apply {
            put("chapters", chosen)
            put("activeSource", activeSource)
            put("availableSources", avail)
        }.toString()
    }

    private fun fetchWeebCentralPages(wcChIdRaw: String): JSONArray {
        val pages = JSONArray()
        val wcChId = wcChIdRaw.replace(Regex("[^a-zA-Z0-9_-]"), "")
        if (wcChId.isEmpty()) return pages
        val html = httpGetString(
            "https://weebcentral.com/chapters/${encodeUrl(wcChId)}/images?is_prev=False&current_page=1&reading_style=long_strip",
            7000
        ) ?: return pages
        val imgRegex = Regex("""<img[^>]+src=["'](https?://[^"']+\.(?:png|jpe?g|webp)(?:\?[^"']*)?)["']""", RegexOption.IGNORE_CASE)
        for (m in imgRegex.findAll(html)) {
            val u = m.groupValues[1]
            if (u.contains("/static/", true) || u.contains("brand", true) || u.contains("logo", true)) continue
            pages.put("/api/manga/image?url=${encodeUrl(u)}")
            if (pages.length() >= 140) break
        }
        return pages
    }

    private fun fetchMangaChapterPages(externalChapterId: String, titleHint: String, chNum: Int): String {
        if (externalChapterId.startsWith("wc:")) {
            val pages = fetchWeebCentralPages(externalChapterId.removePrefix("wc:"))
            if (pages.length() > 0) {
                return JSONObject().put("pages", pages).put("source", "weebcentral").toString()
            }
        }
        if (externalChapterId.startsWith("ck:")) {
            val parts = externalChapterId.split(":")
            val ckSlug = parts.getOrNull(1).orEmpty()
            val ckHid = parts.getOrNull(2).orEmpty()
            val ckChap = parts.getOrNull(3)?.ifBlank { null } ?: chNum.toString()
            val pages = fetchComickPages(ckSlug, ckHid, ckChap)
            if (pages.length() > 0) {
                return JSONObject().put("pages", pages).put("source", "comick").toString()
            }
        }
        if (externalChapterId.isNotEmpty() && !externalChapterId.startsWith("komiku:") && !externalChapterId.startsWith("wc:") && !externalChapterId.startsWith("ck:")) {
            val raw = httpGetString("https://api.mangadex.org/at-home/server/$externalChapterId", 5500)
            val json = runCatching { JSONObject(raw ?: "{}") }.getOrNull()
            val base = json?.optString("baseUrl").orEmpty()
            val ch = json?.optJSONObject("chapter")
            val hash = ch?.optString("hash").orEmpty()
            // CRITICAL: Always load ORIGINAL uncompressed Full-HD `/data/` pages first!
            val fullHdFiles = ch?.optJSONArray("data")
            val fallbackFiles = ch?.optJSONArray("dataSaver")
            val useFullHd = fullHdFiles != null && fullHdFiles.length() > 0
            val files = if (useFullHd) fullHdFiles else fallbackFiles
            val qualitySegment = if (useFullHd) "data" else "data-saver"
            if (base.isNotEmpty() && hash.isNotEmpty() && files != null && files.length() > 0) {
                val pages = JSONArray()
                for (i in 0 until min(120, files.length())) {
                    val f = files.optString(i)
                    pages.put("/api/manga/image?url=${encodeUrl("$base/$qualitySegment/$hash/$f")}")
                }
                return JSONObject().put("pages", pages).put("source", "mangadex").toString()
            }
        }
        // Dynamic mirror recovery by title + chapter number across WeebCentral & ComicK
        if (titleHint.isNotBlank()) {
            val wcList = fetchWeebCentralChapters("", titleHint)
            var matchedWcId = ""
            for (i in 0 until wcList.length()) {
                val c = wcList.optJSONObject(i) ?: continue
                if (c.optDouble("number", -1.0).toInt() == chNum) {
                    matchedWcId = c.optString("externalChapterId").removePrefix("wc:")
                    break
                }
            }
            if (matchedWcId.isEmpty() && wcList.length() > 0) {
                val idx = (chNum - 1).coerceIn(0, wcList.length() - 1)
                matchedWcId = wcList.optJSONObject(idx)?.optString("externalChapterId").orEmpty().removePrefix("wc:")
            }
            if (matchedWcId.isNotEmpty()) {
                val wcPages = fetchWeebCentralPages(matchedWcId)
                if (wcPages.length() > 0) {
                    return JSONObject().put("pages", wcPages).put("source", "weebcentral").toString()
                }
            }

            val ckList = fetchComickChapters("", titleHint)
            var matchedCk: JSONObject? = null
            for (i in 0 until ckList.length()) {
                val c = ckList.optJSONObject(i) ?: continue
                if (c.optDouble("number", -1.0).toInt() == chNum) {
                    matchedCk = c
                    break
                }
            }
            if (matchedCk == null && ckList.length() > 0) {
                val idx = (chNum - 1).coerceIn(0, ckList.length() - 1)
                matchedCk = ckList.optJSONObject(idx)
            }
            val ext = matchedCk?.optString("externalChapterId").orEmpty()
            if (ext.startsWith("ck:")) {
                val parts = ext.split(":")
                val ckPages = fetchComickPages(parts.getOrNull(1).orEmpty(), parts.getOrNull(2).orEmpty(), parts.getOrNull(3).orEmpty())
                if (ckPages.length() > 0) {
                    return JSONObject().put("pages", ckPages).put("source", "comick").toString()
                }
            }
        }
        return JSONObject().put("pages", JSONArray()).put("source", "unavailable").toString()
    }

    // -------------------------------------------------------------------------
    // Image Proxy & Video Proxy
    // -------------------------------------------------------------------------
    private fun handleImageProxy(q: Map<String, String>, out: OutputStream) {
        val targetUrl = (q["url"] ?: "").trim()
        val title = (q["title"] ?: "soraka.tv").trim()
        val cacheKey = "$targetUrl|$title"
        imageCache.get(cacheKey)?.let { hit ->
            writeResponse(out, 200, hit.contentType, hit.bytes, mapOf("Cache-Control" to "public, max-age=86400"))
            return
        }

        if ((targetUrl.startsWith("https://") || targetUrl.startsWith("http://")) && !isBlockedSourceImageUrl(targetUrl)) {
            val isMangaDex = targetUrl.contains("mangadex.", ignoreCase = true)
            val ref = when {
                isMangaDex -> "https://mangadex.org/"
                targetUrl.contains("planeptune.us") || targetUrl.contains("compsci88.com") || targetUrl.contains("lowee.us") || targetUrl.contains("leanbox.us") || targetUrl.contains("lastation.us") || targetUrl.contains("weebcentral.com") -> "https://weebcentral.com/"
                targetUrl.contains("readdetectiveconan.com") || targetUrl.contains("mangapill.com") -> "https://mangapill.com/"
                targetUrl.contains("anilist.") -> "https://anilist.co/"
                targetUrl.contains("kitsu.") -> "https://kitsu.app/"
                targetUrl.contains("shikimori.") -> "https://shikimori.one/"
                else -> ""
            }
            var fetched = httpGetBytes(targetUrl, ref, 6500, isMangaDex)
            if ((fetched == null || fetched.bytes.size <= 256) && isMangaDex && Regex("""\.(?:512|256)\.jpg$""", RegexOption.IGNORE_CASE).containsMatchIn(targetUrl)) {
                val origCover = targetUrl.replace(Regex("""\.(?:512|256)\.jpg$""", RegexOption.IGNORE_CASE), "")
                fetched = httpGetBytes(origCover, "https://mangadex.org/", 6500, true)
            }
            if (fetched == null && ref.isNotEmpty()) {
                fetched = httpGetBytes(targetUrl, "", 6500, false)
            }
            if (fetched != null && fetched.bytes.size > 256 && fetched.contentType.startsWith("image/")) {
                imageCache.put(cacheKey, fetched)
                writeResponse(out, 200, fetched.contentType, fetched.bytes, mapOf("Cache-Control" to "public, max-age=86400"))
                return
            }
        }

        // Artwork rescue via AniList (Anime + Manga) + Shikimori + Kitsu
        if (title.isNotEmpty() && !title.equals("soraka.tv", true)) {
            val cleanTitle = cleanSankaTitle(title)
            val withoutEdition = cleanTitle.replace(
                Regex("""\s*(?:\((?:digital\s*)?(?:official\s*)?(?:full\s*)?colou?red(?:\s*comics?)?(?:\s*edition)?\)|(?:digital\s+)?(?:official\s+)?(?:full\s+)?colou?red(?:\s+comics?)?(?:\s+edition)?|(?:fan\s+)?colou?red(?:\s+edition)?|remastered|uncensored|complete\s+edition|omnibus)\s*$""", RegexOption.IGNORE_CASE),
                ""
            ).trim()
            val shortTitle = withoutEdition.split(Regex("""[:\-–—]"""), 2)[0].trim()
            val queries = listOf(cleanTitle, withoutEdition, shortTitle).filter { it.length >= 3 }.distinct()
            var bestUrl = ""
            for (qItem in queries) {
                val aniMatches = searchAniList(qItem, "ANIME", 5, true) + searchAniList(qItem, "MANGA", 5, true)
                bestUrl = aniMatches.firstOrNull {
                    scoreTitleMatch(cleanTitle, it.optString("title")) >= 46 ||
                        scoreTitleMatch(qItem, it.optString("title")) >= 55
                }
                    ?.optString("coverUrl").orEmpty()
                    .ifEmpty { fetchShikimoriBestPoster(qItem) }
                    .ifEmpty { fetchKitsuBestPoster(qItem) }
                if (bestUrl.startsWith("http")) break
            }
            if (bestUrl.startsWith("http")) {
                val ref = if (bestUrl.contains("shikimori.")) "https://shikimori.one/" else "https://anilist.co/"
                val fetched = httpGetBytes(bestUrl, ref, 6000, false)
                if (fetched != null && fetched.bytes.size > 256) {
                    imageCache.put(cacheKey, fetched)
                    writeResponse(out, 200, fetched.contentType, fetched.bytes, mapOf("Cache-Control" to "public, max-age=86400"))
                    return
                }
            }
        }

        val svg = buildArtworkSvg(title).toByteArray(StandardCharsets.UTF_8)
        writeResponse(out, 200, "image/svg+xml; charset=utf-8", svg)
    }

    private fun handleVideoProxy(q: Map<String, String>, reqHeaders: Map<String, String>, out: OutputStream) {
        val targetUrl = (q["url"] ?: "").trim()
        val refHint = (q["ref"] ?: "").trim()
        if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://")) {
            writeJson(out, 400, """{"error":"Invalid video URL"}""")
            return
        }

        var conn: HttpURLConnection? = null
        try {
            conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 10000
                readTimeout = 20000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36")
                setRequestProperty("Accept", "*/*")
                if (refHint.startsWith("http") && !targetUrl.contains("googlevideo.com")) {
                    setRequestProperty("Referer", refHint)
                }
                reqHeaders["range"]?.let { setRequestProperty("Range", it) }
            }

            val status = conn.responseCode
            val contentType = conn.contentType ?: "video/mp4"
            if (status >= 400) {
                writeJson(out, status, """{"error":"Video unavailable"}""")
                return
            }

            val isM3u8 = contentType.contains("mpegurl", true) || targetUrl.contains(".m3u8", true)
            if (isM3u8) {
                val playlist = conn.inputStream.bufferedReader().readText()
                val rewritten = playlist.lines().joinToString("\n") { line ->
                    val tr = line.trim()
                    if (tr.isEmpty() || tr.startsWith("#")) line
                    else runCatching {
                        val abs = URL(URL(targetUrl), tr).toString()
                        "/api/video-proxy?url=${encodeUrl(abs)}&ref=${encodeUrl(targetUrl)}"
                    }.getOrDefault(line)
                }
                writeResponse(out, 200, "application/vnd.apple.mpegurl", rewritten.toByteArray(StandardCharsets.UTF_8))
                return
            }

            val extraHeaders = LinkedHashMap<String, String>()
            extraHeaders["Accept-Ranges"] = conn.getHeaderField("Accept-Ranges") ?: "bytes"
            conn.getHeaderField("Content-Range")?.let { extraHeaders["Content-Range"] = it }
            val len = conn.contentLengthLong
            if (len > 0) extraHeaders["Content-Length"] = len.toString()

            val headerText = buildHeaderBlock(status, contentType, extraHeaders)
            out.write(headerText.toByteArray(StandardCharsets.UTF_8))
            val buf = ByteArray(16384)
            conn.inputStream.use { inp ->
                while (true) {
                    val n = inp.read(buf)
                    if (n <= 0) break
                    out.write(buf, 0, n)
                }
            }
            out.flush()
        } catch (_: Exception) {
            // Stream closed or failed
        } finally {
            runCatching { conn?.disconnect() }
        }
    }

    // -------------------------------------------------------------------------
    // Enrichment & External API Clients
    // -------------------------------------------------------------------------
    private fun enrichItemsWithAniListAndKitsu(items: List<JSONObject>, mediaKind: String) {
        if (items.isEmpty()) return
        for (chunk in items.chunked(20)) {
            val varDecls = chunk.indices.joinToString(", ") { "\$s$it: String" }
            val fields = chunk.indices.joinToString("\n") { idx ->
                """
                q$idx: Page(page: 1, perPage: 4) {
                  media(search: ${"$"}s$idx, type: $mediaKind, sort: SEARCH_MATCH, isAdult: false) {
                    idMal episodes averageScore countryOfOrigin seasonYear
                    startDate { year }
                    title { romaji english native }
                    synonyms genres description(asHtml: false)
                    coverImage { large extraLarge }
                    bannerImage
                  }
                }
                """.trimIndent()
            }
            val vars = JSONObject()
            chunk.forEachIndexed { idx, item -> vars.put("s$idx", item.optString("title")) }
            val root = postAniList("query ($varDecls) { $fields }", vars)
            val data = root?.optJSONObject("data")

            chunk.forEachIndexed { idx, item ->
                val list = data?.optJSONObject("q$idx")?.optJSONArray("media") ?: JSONArray()
                val title = item.optString("title")
                var bestScore = 0
                var bestMedia: JSONObject? = null
                for (mi in 0 until list.length()) {
                    val cand = list.optJSONObject(mi) ?: continue
                    val tObj = cand.optJSONObject("title")
                    val names = listOfNotNull(
                        tObj?.optString("romaji"),
                        tObj?.optString("english"),
                        tObj?.optString("native")
                    )
                    val sc = names.maxOfOrNull { scoreTitleMatch(title, it) } ?: 0
                    if (sc > bestScore) {
                        bestScore = sc
                        bestMedia = cand
                    }
                }
                if (bestScore >= 48 && bestMedia != null) {
                    val cov = bestMedia.optJSONObject("coverImage")
                    val cover = cov?.optString("extraLarge")?.ifEmpty { cov.optString("large") }.orEmpty()
                    val banner = bestMedia.optString("bannerImage").ifEmpty { cover }
                    if (cover.isNotEmpty() && isBlockedSourceImageUrl(item.optString("coverUrl"))) {
                        item.put("coverUrl", cover)
                        item.put("bannerUrl", banner)
                    }
                    val syn = bestMedia.optString("description").replace(Regex("<[^>]+>"), " ").trim()
                    if (syn.isNotEmpty()) item.put("synopsis", syn)
                    val malId = bestMedia.optInt("idMal", 0)
                    if (malId > 0) item.put("malId", malId)
                } else if (isBlockedSourceImageUrl(item.optString("coverUrl"))) {
                    val rescuedUrl = fetchShikimoriBestPoster(title).ifEmpty { fetchKitsuBestPoster(title) }
                    if (rescuedUrl.isNotEmpty()) {
                        item.put("coverUrl", rescuedUrl)
                        item.put("bannerUrl", rescuedUrl)
                    } else {
                        item.put("coverUrl", "/api/image-proxy?title=${encodeUrl(title)}")
                        item.put("bannerUrl", "/api/image-proxy?title=${encodeUrl(title)}")
                    }
                }
            }
        }
    }

    private fun isAdultJsonItem(item: JSONObject): Boolean {
        if (item.optBoolean("isAdult", false)) return true
        if (item.optString("contentRating").equals("adult", true)) return true
        val genres = item.optJSONArray("genres")
        if (genres != null) {
            for (i in 0 until genres.length()) {
                val g = genres.optString(i).lowercase(Locale.US)
                if (g in setOf("hentai", "erotica", "pornographic", "adult 18+", "adult", "18+", "nsfw", "smut")) {
                    return true
                }
            }
        }
        return false
    }

    private fun filterSfwJsonArray(arr: JSONArray): JSONArray {
        val out = JSONArray()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            if (!isAdultJsonItem(item)) out.put(item)
        }
        return out
    }

    private fun fetchShikimoriBestPoster(title: String): String {
        val q = cleanSankaTitle(title)
        val raw = httpGetString("https://shikimori.one/api/animes?search=${encodeUrl(q)}&limit=5", 4000)
            ?: return ""
        val list = runCatching { JSONArray(raw) }.getOrNull() ?: return ""
        var bestScore = 0
        var bestPoster = ""
        for (i in 0 until list.length()) {
            val entry = list.optJSONObject(i) ?: continue
            val names = listOfNotNull(entry.optString("name"), entry.optString("russian"))
            val sc = names.maxOfOrNull { scoreTitleMatch(q, it) } ?: 0
            if (sc > bestScore && sc >= 48) {
                val imgObj = entry.optJSONObject("image")
                val rel = imgObj?.optString("original")?.ifEmpty { imgObj.optString("preview") }.orEmpty()
                if (rel.isNotEmpty()) {
                    bestScore = sc
                    bestPoster = if (rel.startsWith("http")) rel else "https://shikimori.one$rel"
                }
            }
        }
        return bestPoster
    }

    private fun hydratePersistedCaches() {
        val now = System.currentTimeMillis()
        prefs.getString("cache_home_feed", null)?.takeIf { it.length > 20 }?.let {
            homeFeedCache = CacheEntry(now + 10 * 60_000L, it)
        }
        prefs.getString("cache_manga_feed", null)?.takeIf { it.length > 20 }?.let {
            mangaFeedCache = CacheEntry(now + 10 * 60_000L, it)
        }
        prefs.getString("cache_schedule_feed", null)?.takeIf { it.length > 20 }?.let {
            scheduleCache = CacheEntry(now + 10 * 60_000L, it)
        }
    }

    private fun persistJsonCache(key: String, payload: String) {
        runCatching { prefs.edit().putString(key, payload).apply() }
    }

    private fun fetchJikanTop(kind: String, page: Int = 1): List<JSONObject> {
        val safePage = page.coerceIn(1, 50)
        val raw = httpGetString("https://api.jikan.moe/v4/top/$kind?page=$safePage&limit=20&sfw=true", 5000)
            ?: return emptyList()
        val list = runCatching { JSONObject(raw).optJSONArray("data") }.getOrNull() ?: return emptyList()
        val isManga = kind == "manga"
        val out = ArrayList<JSONObject>()
        for (i in 0 until list.length()) {
            val e = list.optJSONObject(i) ?: continue
            val title = e.optString("title_english").ifEmpty { e.optString("title", "Untitled") }.trim()
            val rawType = e.optString("type", "").lowercase(Locale.US)
            val mediaType = when {
                isManga && rawType.contains("manhwa") -> "Manhwa"
                isManga && rawType.contains("manhua") -> "Manhua"
                isManga -> "Manga"
                rawType == "movie" -> "Movie"
                else -> "Anime"
            }
            val origin = when (mediaType) {
                "Manhwa" -> "Korean"
                "Manhua" -> "Chinese"
                else -> "Japanese"
            }
            val imgs = e.optJSONObject("images")
            val cover = imgs?.optJSONObject("webp")?.optString("large_image_url").orEmpty()
                .ifEmpty { imgs?.optJSONObject("jpg")?.optString("large_image_url").orEmpty() }
            val genres = JSONArray()
            val gArr = e.optJSONArray("genres")
            if (gArr != null) {
                for (gi in 0 until min(5, gArr.length())) {
                    val gName = gArr.optJSONObject(gi)?.optString("name").orEmpty()
                    if (gName.isNotEmpty()) genres.put(gName)
                }
            }
            if (genres.length() == 0) genres.put(mediaType)
            out.add(JSONObject().apply {
                put("id", "jikan-${if (isManga) "m" else "a"}-${e.optInt("mal_id", i)}")
                put("title", title)
                put("mediaType", mediaType)
                put("origin", origin)
                put("year", e.optInt("year", 2024).let { if (it > 0) it else 2024 })
                put("status", if (e.optBoolean("airing") || e.optBoolean("publishing")) "Ongoing" else "Completed")
                put("studioOrAuthor", "MAL Worldwide")
                put("rating", e.optDouble("score", 8.4).let { if (it > 0) it else 8.4 })
                put("ratingCount", max(100, e.optInt("scored_by", 1000)))
                put("popularity", max(500, e.optInt("members", 5000)))
                put("genres", genres)
                put("synopsis", e.optString("synopsis", "$title on soraka.tv").take(420))
                put("coverUrl", cover)
                put("bannerUrl", cover)
                put("audioLanguages", if (isManga) JSONArray() else JSONArray().put("Japanese").put("English"))
                put("subtitleLanguages", JSONArray().put("English").put("Bangla"))
                put("resolutions", if (isManga) JSONArray() else JSONArray().put("Auto").put("1080p").put("720p"))
                put("episodeCount", if (isManga) 0 else max(1, e.optInt("episodes", 12)))
                put("chapterCount", if (isManga) max(1, e.optInt("chapters", 36)) else 0)
                put("sourceLabel", "Jikan / MAL Global")
                put("isAdult", false)
                put("contentRating", "safe")
            })
        }
        return out
    }

    private fun fetchShikimoriPopular(kind: String, limit: Int, page: Int = 1): List<JSONObject> {
        val raw = httpGetString(
            "https://shikimori.one/api/$kind?order=popularity&limit=$limit&page=$page&censored=true",
            5000
        ) ?: return emptyList()
        val list = runCatching { JSONArray(raw) }.getOrNull() ?: return emptyList()
        val out = ArrayList<JSONObject>()
        for (i in 0 until list.length()) {
            val entry = list.optJSONObject(i) ?: continue
            val mapped = mapShikimoriItem(entry, kind)
            if (!isAdultJsonItem(mapped)) out.add(mapped)
        }
        return out
    }

    private fun queryShikimori(query: String, kind: String, includeAdult: Boolean): List<JSONObject> {
        val censoredFlag = if (includeAdult) "false" else "true"
        val raw = httpGetString(
            "https://shikimori.one/api/$kind?search=${encodeUrl(query)}&limit=16&censored=$censoredFlag",
            5000
        ) ?: return emptyList()
        val list = runCatching { JSONArray(raw) }.getOrNull() ?: return emptyList()
        val out = ArrayList<JSONObject>()
        for (i in 0 until list.length()) {
            val entry = list.optJSONObject(i) ?: continue
            out.add(mapShikimoriItem(entry, kind))
        }
        return out
    }

    private fun mapShikimoriItem(entry: JSONObject, kind: String): JSONObject {
        val isManga = kind == "mangas"
        val rawKind = entry.optString("kind", "").lowercase(Locale.US)
        val ratingRaw = entry.optString("rating", "").lowercase(Locale.US)
        val isAdult = ratingRaw == "rx" || rawKind == "hentai" || rawKind == "erotica"
        val mediaType = when {
            isManga && rawKind == "manhwa" -> "Manhwa"
            isManga && rawKind == "manhua" -> "Manhua"
            isManga -> "Manga"
            rawKind == "movie" -> "Movie"
            else -> "Anime"
        }
        val origin = when (mediaType) {
            "Manhwa" -> "Korean"
            "Manhua" -> "Chinese"
            else -> "Japanese"
        }
        val title = entry.optString("name", "Untitled").trim()
        val imgObj = entry.optJSONObject("image")
        val relImg = imgObj?.optString("original")?.ifEmpty { imgObj.optString("preview") }.orEmpty()
        val cover = if (relImg.startsWith("http")) relImg
        else if (relImg.isNotEmpty()) "https://shikimori.one$relImg"
        else "/api/artwork/shiki-${entry.optInt("id")}.svg?title=${encodeUrl(title)}"
        val score = entry.optString("score", "8.0").toDoubleOrNull()?.let { if (it > 0) it else 8.0 } ?: 8.0
        val airedOn = entry.optString("aired_on", "2024")
        val year = airedOn.take(4).toIntOrNull() ?: 2024
        val status = when (entry.optString("status").lowercase(Locale.US)) {
            "released" -> "Completed"
            "anons" -> "Upcoming"
            else -> "Ongoing"
        }
        val genres = JSONArray()
        if (isAdult) genres.put("Hentai").put("Adult 18+")
        else genres.put(if (isManga) "Manga" else "Anime")

        return JSONObject().apply {
            put("id", "shiki-${if (isManga) "m" else "a"}-${entry.optInt("id")}")
            put("title", title)
            put("mediaType", mediaType)
            put("origin", origin)
            put("year", year)
            put("status", status)
            put("studioOrAuthor", "Shikimori / MAL Global")
            put("rating", score)
            put("ratingCount", 950)
            put("popularity", 880)
            put("genres", genres)
            put("synopsis", "$title — Worldwide $mediaType catalog entry on soraka.tv.")
            put("coverUrl", cover)
            put("bannerUrl", cover)
            put("audioLanguages", if (isManga) JSONArray() else JSONArray().put("Japanese").put("English"))
            put("subtitleLanguages", JSONArray().put("English").put("Bangla"))
            put("resolutions", if (isManga) JSONArray() else JSONArray().put("Auto").put("1080p").put("720p").put("480p"))
            put("episodeCount", if (isManga) 0 else max(1, entry.optInt("episodes", entry.optInt("episodes_aired", 12))))
            put("chapterCount", if (isManga) max(1, entry.optInt("chapters", 24)) else 0)
            put("sourceLabel", if (isAdult) "Shikimori 18+" else "Shikimori / MAL")
            put("isAdult", isAdult)
            put("contentRating", if (isAdult) "adult" else "safe")
        }
    }

    private fun queryKitsuCatalog(query: String, kind: String, includeAdult: Boolean): List<JSONObject> {
        val raw = httpGetString(
            "https://kitsu.io/api/edge/$kind?filter[text]=${encodeUrl(query)}&page[limit]=12",
            4500
        ) ?: return emptyList()
        val list = runCatching { JSONObject(raw).optJSONArray("data") }.getOrNull() ?: return emptyList()
        val isManga = kind == "manga"
        val out = ArrayList<JSONObject>()
        for (i in 0 until list.length()) {
            val row = list.optJSONObject(i) ?: continue
            val attrs = row.optJSONObject("attributes") ?: continue
            val nsfw = attrs.optBoolean("nsfw", false) || attrs.optString("ageRating").equals("R18", true)
            if (nsfw && !includeAdult) continue
            val title = attrs.optString("canonicalTitle").ifEmpty {
                attrs.optJSONObject("titles")?.optString("en").orEmpty()
            }.ifEmpty { "Untitled" }
            val pi = attrs.optJSONObject("posterImage")
            val cover = pi?.optString("large")?.ifEmpty { pi.optString("original") }.orEmpty()
                .ifEmpty { "/api/artwork/kitsu-${row.optString("id")}.svg?title=${encodeUrl(title)}" }
            val ci = attrs.optJSONObject("coverImage")
            val banner = ci?.optString("large")?.ifEmpty { ci.optString("original") }.orEmpty().ifEmpty { cover }
            val subType = attrs.optString("subtype", "").lowercase(Locale.US)
            val mediaType = when {
                isManga && subType == "manhwa" -> "Manhwa"
                isManga && subType == "manhua" -> "Manhua"
                isManga -> "Manga"
                subType == "movie" -> "Movie"
                else -> "Anime"
            }
            val origin = when (mediaType) {
                "Manhwa" -> "Korean"
                "Manhua" -> "Chinese"
                else -> "Japanese"
            }
            val score100 = attrs.optString("averageRating", "80").toDoubleOrNull() ?: 80.0
            val year = attrs.optString("startDate", "2024").take(4).toIntOrNull() ?: 2024
            val genres = JSONArray()
            if (nsfw) genres.put("Hentai").put("Adult 18+")
            else genres.put(if (isManga) "Manga" else "Anime")

            out.add(JSONObject().apply {
                put("id", "kitsu-${if (isManga) "m" else "a"}-${row.optString("id")}")
                put("title", title)
                put("mediaType", mediaType)
                put("origin", origin)
                put("year", year)
                put("status", if (attrs.optString("status") == "finished") "Completed" else "Ongoing")
                put("studioOrAuthor", "Kitsu Worldwide")
                put("rating", ((score100 / 10.0) * 10).toInt() / 10.0)
                put("ratingCount", 640)
                put("popularity", 820)
                put("genres", genres)
                put("synopsis", attrs.optString("synopsis", "$title on soraka.tv").take(420))
                put("coverUrl", cover)
                put("bannerUrl", banner)
                put("audioLanguages", if (isManga) JSONArray() else JSONArray().put("Japanese").put("English"))
                put("subtitleLanguages", JSONArray().put("English").put("Bangla"))
                put("resolutions", if (isManga) JSONArray() else JSONArray().put("Auto").put("1080p").put("720p").put("480p"))
                put("episodeCount", if (isManga) 0 else max(1, attrs.optInt("episodeCount", 12)))
                put("chapterCount", if (isManga) max(1, attrs.optInt("chapterCount", 24)) else 0)
                put("sourceLabel", if (nsfw) "Kitsu 18+" else "Kitsu Worldwide")
                put("isAdult", nsfw)
                put("contentRating", if (nsfw) "adult" else "safe")
            })
        }
        return out
    }

    private fun fetchKitsuBestPoster(title: String): String {
        val q = cleanSankaTitle(title)
        val raw = httpGetString("https://kitsu.io/api/edge/anime?filter[text]=${encodeUrl(q)}&page[limit]=5", 4000)
            ?: return ""
        val list = runCatching { JSONObject(raw).optJSONArray("data") }.getOrNull() ?: return ""
        var bestScore = 0
        var bestPoster = ""
        for (i in 0 until list.length()) {
            val attrs = list.optJSONObject(i)?.optJSONObject("attributes") ?: continue
            val titles = attrs.optJSONObject("titles")
            val names = listOfNotNull(
                attrs.optString("canonicalTitle"),
                titles?.optString("en"),
                titles?.optString("en_jp")
            )
            val sc = names.maxOfOrNull { scoreTitleMatch(q, it) } ?: 0
            if (sc > bestScore && sc >= 48) {
                val pi = attrs.optJSONObject("posterImage")
                val u = pi?.optString("large")?.ifEmpty { pi.optString("original") }.orEmpty()
                if (u.isNotEmpty()) {
                    bestScore = sc
                    bestPoster = u
                }
            }
        }
        return bestPoster
    }

    private fun searchAniList(query: String, mediaType: String, perPage: Int, includeAdult: Boolean = false): List<JSONObject> {
        val adultArg = if (includeAdult) "" else ", isAdult: false"
        val gql = """
            query (${"$"}q: String, ${"$"}type: MediaType, ${"$"}n: Int) {
              Page(page: 1, perPage: ${"$"}n) {
                media(search: ${"$"}q, type: ${"$"}type$adultArg, sort: SEARCH_MATCH) {
                  id idMal type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl isAdult
                  startDate { year } title { romaji english native } synonyms genres description(asHtml: false)
                  coverImage { large extraLarge } bannerImage trailer { id site }
                  studios(isMain: true) { nodes { name } }
                }
              }
            }
        """.trimIndent()
        val vars = JSONObject().put("q", query).put("type", mediaType).put("n", perPage)
        val root = postAniList(gql, vars) ?: return emptyList()
        val list = root.optJSONObject("data")?.optJSONObject("Page")?.optJSONArray("media") ?: return emptyList()
        val out = ArrayList<JSONObject>()
        for (i in 0 until list.length()) {
            out.add(mapAniListMedia(list.optJSONObject(i) ?: continue))
        }
        return out
    }

    private fun queryMangaDex(query: String, includeAdult: Boolean = false): JSONArray {
        val ratingParams = if (includeAdult) {
            "contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic"
        } else {
            "contentRating[]=safe&contentRating[]=suggestive"
        }
        val raw = httpGetString(
            "https://api.mangadex.org/manga?title=${encodeUrl(query)}&limit=14&includes[]=cover_art&$ratingParams",
            4500
        ) ?: return JSONArray()
        val list = runCatching { JSONObject(raw).optJSONArray("data") }.getOrNull() ?: return JSONArray()
        val out = JSONArray()
        for (i in 0 until list.length()) {
            val m = list.optJSONObject(i) ?: continue
            val attrs = m.optJSONObject("attributes") ?: continue
            val tObj = attrs.optJSONObject("title") ?: JSONObject()
            val title = tObj.optString("en").ifEmpty { tObj.optString("ja-ro") }.ifEmpty { "Manga #${i + 1}" }
            var coverFile = ""
            val rels = m.optJSONArray("relationships") ?: JSONArray()
            for (ri in 0 until rels.length()) {
                val r = rels.optJSONObject(ri) ?: continue
                if (r.optString("type") == "cover_art") {
                    coverFile = r.optJSONObject("attributes")?.optString("fileName").orEmpty()
                }
            }
            val mid = m.optString("id")
            val origLang = attrs.optString("originalLanguage", "ja")
            val mediaType = when (origLang) {
                "ko" -> "Manhwa"
                "zh", "zh-hk" -> "Manhua"
                "en" -> "Comic"
                else -> "Manga"
            }
            val origin = when (origLang) {
                "ko" -> "Korean"
                "zh", "zh-hk" -> "Chinese"
                "en" -> "English"
                else -> "Japanese"
            }
            val cr = attrs.optString("contentRating", "safe").lowercase(Locale.US)
            val isAdult = cr == "erotica" || cr == "pornographic"
            val genres = JSONArray()
            if (isAdult) genres.put("Erotica").put("Adult 18+")
            else genres.put("Action").put("Adventure")
            val cover = if (coverFile.isNotEmpty()) "https://uploads.mangadex.org/covers/$mid/$coverFile.512.jpg"
            else "/api/artwork/md-$mid.svg?title=${encodeUrl(title)}"
            out.put(JSONObject().apply {
                put("id", "md-$mid")
                put("title", title)
                put("mediaType", mediaType)
                put("origin", origin)
                put("year", attrs.optInt("year", 2024))
                put("status", if (attrs.optString("status") == "completed") "Completed" else "Ongoing")
                put("studioOrAuthor", "MangaDex Author")
                put("rating", 8.4)
                put("ratingCount", 520)
                put("popularity", 800)
                put("genres", genres)
                put("synopsis", attrs.optJSONObject("description")?.optString("en", "$title on soraka.tv").orEmpty())
                put("coverUrl", cover)
                put("bannerUrl", cover)
                put("audioLanguages", JSONArray())
                put("subtitleLanguages", JSONArray().put("English").put("Bangla"))
                put("resolutions", JSONArray())
                put("episodeCount", 0)
                put("chapterCount", 24)
                put("sourceLabel", if (isAdult) "MangaDex 18+" else "MangaDex Worldwide")
                put("isAdult", isAdult)
                put("contentRating", if (isAdult) "adult" else if (cr == "suggestive") "suggestive" else "safe")
            })
        }
        return out
    }

    private fun queryMangaDexGlobalComics(): JSONArray {
        val raw = httpGetString(
            "https://api.mangadex.org/manga?originalLanguage[]=en&order[followedCount]=desc&limit=10&includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive",
            4500
        ) ?: return JSONArray()
        val list = runCatching { JSONObject(raw).optJSONArray("data") }.getOrNull() ?: return JSONArray()
        val out = JSONArray()
        for (i in 0 until list.length()) {
            val m = list.optJSONObject(i) ?: continue
            val attrs = m.optJSONObject("attributes") ?: continue
            val title = attrs.optJSONObject("title")?.optString("en", "Global Comic").orEmpty()
            var coverFile = ""
            val rels = m.optJSONArray("relationships") ?: JSONArray()
            for (ri in 0 until rels.length()) {
                val r = rels.optJSONObject(ri) ?: continue
                if (r.optString("type") == "cover_art") coverFile = r.optJSONObject("attributes")?.optString("fileName").orEmpty()
            }
            val mid = m.optString("id")
            val cover = if (coverFile.isNotEmpty()) "https://uploads.mangadex.org/covers/$mid/$coverFile.512.jpg"
            else "/api/artwork/md-comic-$mid.svg?title=${encodeUrl(title)}"
            out.put(JSONObject().apply {
                put("id", "md-comic-$mid")
                put("title", title)
                put("mediaType", "Comic")
                put("origin", "English")
                put("year", attrs.optInt("year", 2024))
                put("status", "Ongoing")
                put("studioOrAuthor", "Global Comics")
                put("rating", 8.5)
                put("ratingCount", 420)
                put("popularity", 790)
                put("genres", JSONArray().put("Adventure").put("Fantasy"))
                put("synopsis", "$title — Global comic series on soraka.tv.")
                put("coverUrl", cover)
                put("bannerUrl", cover)
                put("audioLanguages", JSONArray())
                put("subtitleLanguages", JSONArray().put("English"))
                put("resolutions", JSONArray())
                put("episodeCount", 0)
                put("chapterCount", 32)
                put("sourceLabel", "Global Comics")
            })
        }
        return out
    }

    // -------------------------------------------------------------------------
    // Mappers & Helpers
    // -------------------------------------------------------------------------
    private fun mapAniListMedia(m: JSONObject): JSONObject {
        val tObj = m.optJSONObject("title") ?: JSONObject()
        val title = tObj.optString("english").ifEmpty { tObj.optString("romaji") }.ifEmpty { tObj.optString("native", "Anime") }
        val country = m.optString("countryOfOrigin", "JP")
        val type = m.optString("type", "ANIME")
        val format = m.optString("format", "TV")
        val mediaType = when {
            type == "MANGA" && country == "KR" -> "Manhwa"
            type == "MANGA" && country == "CN" -> "Manhua"
            type == "MANGA" -> "Manga"
            format == "MOVIE" -> "Movie"
            country == "CN" -> "Donghua"
            else -> "Anime"
        }
        val origin = when (country) {
            "KR" -> "Korean"
            "CN" -> "Chinese"
            "US", "GB" -> "English"
            else -> "Japanese"
        }
        val status = when (m.optString("status")) {
            "FINISHED" -> "Completed"
            "NOT_YET_RELEASED" -> "Upcoming"
            else -> "Ongoing"
        }
        val cov = m.optJSONObject("coverImage")
        val cover = cov?.optString("extraLarge")?.ifEmpty { cov.optString("large") }.orEmpty()
        val banner = m.optString("bannerImage").ifEmpty { cover }
        val tr = m.optJSONObject("trailer")
        val ytId = if (tr?.optString("site") == "youtube") tr.optString("id") else ""
        val studios = m.optJSONObject("studios")?.optJSONArray("nodes")
        val studioName = studios?.optJSONObject(0)?.optString("name")?.ifEmpty { "Studio" } ?: "AniList Creator"
        val score = m.optInt("averageScore", 82).let { if (it > 0) (it / 10.0) else 8.2 }
        val eps = m.optInt("episodes", 0).let { if (it > 0) it else max(1, (m.optJSONObject("nextAiringEpisode")?.optInt("episode", 13) ?: 13) - 1) }
        val aliasesArr = JSONArray()
        val seenAliases = LinkedHashSet<String>()
        listOf(tObj.optString("romaji"), tObj.optString("english"), tObj.optString("native")).forEach { a ->
            val trimmed = a.trim()
            if (trimmed.isNotEmpty() && seenAliases.add(trimmed)) aliasesArr.put(trimmed)
        }
        val syns = m.optJSONArray("synonyms")
        if (syns != null) {
            for (si in 0 until syns.length()) {
                val s = syns.optString(si).trim()
                if (s.isNotEmpty() && seenAliases.add(s)) aliasesArr.put(s)
            }
        }

        return JSONObject().apply {
            put("id", "anilist-${m.optInt("id")}")
            put("title", title)
            put("nativeTitle", tObj.optString("native", ""))
            put("aliases", aliasesArr)
            put("mediaType", mediaType)
            put("origin", origin)
            put("year", m.optInt("seasonYear", 0).let { if (it > 0) it else m.optJSONObject("startDate")?.optInt("year", 2025) ?: 2025 })
            put("status", status)
            put("studioOrAuthor", studioName)
            put("rating", score)
            put("ratingCount", 1200)
            put("popularity", m.optInt("popularity", 5000))
            put("genres", m.optJSONArray("genres") ?: JSONArray().put("Action"))
            put("synopsis", m.optString("description", "$title on soraka.tv").replace(Regex("<[^>]+>"), " ").trim())
            put("coverUrl", cover)
            put("bannerUrl", banner)
            put("audioLanguages", if (type == "MANGA") JSONArray() else JSONArray().put("Japanese").put("English"))
            put("subtitleLanguages", JSONArray().put("English").put("Bangla"))
            put("resolutions", if (type == "MANGA") JSONArray() else JSONArray().put("Auto").put("1080p").put("720p").put("480p"))
            put("episodeCount", if (type == "MANGA") 0 else eps)
            put("chapterCount", if (type == "MANGA") m.optInt("chapters", 24).coerceAtLeast(1) else 0)
            put("sourceLabel", if (m.optBoolean("isAdult", false)) "AniList 18+" else "AniList Worldwide")
            put("isAdult", m.optBoolean("isAdult", false))
            put("contentRating", if (m.optBoolean("isAdult", false)) "adult" else "safe")
            if (ytId.isNotEmpty()) put("trailerYoutubeId", ytId)
            val malId = m.optInt("idMal", 0)
            if (malId > 0) put("malId", malId)
        }
    }

    private fun mapSankaCard(entry: JSONObject, kind: String, index: Int): JSONObject {
        val title = cleanSankaTitle(entry.optString("title", "Untitled Anime"))
        val animeId = entry.optString("animeId", normalizeMediaId(title))
        val id = normalizeMediaId("sanka-$animeId")
        val statusRaw = entry.optString("status", "").lowercase(Locale.US)
        val isCompleted = kind == "completed" || statusRaw == "completed" || statusRaw == "finished"
        val epCount = max(1, entry.optInt("episodes", 12))
        val score = parseScore(entry.optString("score", "8.3"))
        val poster = entry.optString("poster", "")
        val cover = poster.ifEmpty { "/api/artwork/$id.svg?title=${encodeUrl(title)}" }

        return JSONObject().apply {
            put("id", id)
            put("title", title)
            put("mediaType", "Anime")
            put("origin", "Japanese")
            put("year", 2026)
            put("status", if (isCompleted) "Completed" else "Ongoing")
            put("studioOrAuthor", "Otakudesu / Sanka Feed")
            put("rating", score)
            put("ratingCount", 900 + index * 25)
            put("popularity", max(400, 960 - index * 12))
            put("genres", extractGenres(entry.optJSONArray("genreList")))
            put("synopsis", if (isCompleted) "Completed series ($epCount episodes) rated $score/10." else "Currently airing ($epCount episodes released).")
            put("coverUrl", cover)
            put("bannerUrl", cover)
            put("audioLanguages", JSONArray().put("Japanese").put("English").put("Bangla"))
            put("subtitleLanguages", JSONArray().put("English").put("Bangla"))
            put("resolutions", JSONArray().put("Auto").put("720p").put("480p").put("360p"))
            put("episodeCount", epCount)
            put("chapterCount", 0)
            put("sourceLabel", if (isCompleted) "Completed · $epCount Eps" else "Ep $epCount")
            put("sankaAnimeId", animeId)
            put("sankaProvider", "otakudesu")
        }
    }

    private fun extractGenres(arr: JSONArray?): JSONArray {
        val out = JSONArray()
        if (arr != null) {
            for (i in 0 until min(6, arr.length())) {
                val t = arr.optJSONObject(i)?.optString("title").orEmpty()
                if (t.isNotEmpty()) out.put(t)
            }
        }
        if (out.length() == 0) out.put("Anime")
        return out
    }

    private fun cleanSankaTitle(raw: String): String {
        return raw
            .replace('\u2018', '\'')
            .replace('\u2019', '\'')
            .replace('\u201C', '"')
            .replace('\u201D', '"')
            .replace(Regex("""\s*\(Episode\s*\d+[^)]*\)""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""\s*\(Batch\)""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""\s*\[?\s*(?:Subtitle Indonesia|Sub Indo)\s*\]?$""", RegexOption.IGNORE_CASE), "")
            .trim()
    }

    private fun normalizeTitleForMatching(raw: String): String {
        var s = cleanSankaTitle(raw).lowercase(Locale.US)
        s = s.replace(Regex("""ouji[\s-]+sama"""), "oujisama")
        s = s.replace(Regex("""\bseason\s*0*(\d+)\b"""), " season$1 ")
        s = s.replace(Regex("""\b(?:s|cour|part)\s*0*(\d+)\b"""), " season$1 ")
        s = s.replace(Regex("""\biv\b"""), " season4 ")
        s = s.replace(Regex("""\biii\b"""), " season3 ")
        s = s.replace(Regex("""\bii\b"""), " season2 ")
        return s.replace(Regex("[^a-z0-9\\s]+"), " ").replace(Regex("\\s+"), " ").trim()
    }

    private fun scoreTitleMatch(query: String, candidate: String): Int {
        val q = normalizeTitleForMatching(query)
        val c = normalizeTitleForMatching(candidate)
        if (q.isEmpty() || c.isEmpty()) return 0
        if (q == c) return 100
        if (c.contains(q) || q.contains(c)) return 88
        val qTokens = q.split(" ").filter { it.length >= 2 }.toSet()
        val cTokens = c.split(" ").filter { it.length >= 2 }.toSet()
        if (qTokens.isEmpty() || cTokens.isEmpty()) return 0
        val overlap = qTokens.intersect(cTokens).size
        return ((overlap.toDouble() / max(qTokens.size, cTokens.size)) * 85.0).toInt()
    }

    private fun isBlockedSourceImageUrl(url: String?): Boolean {
        if (url.isNullOrBlank()) return true
        val low = url.lowercase(Locale.US)
        return low.contains("otakudesu.") || low.contains("samehadaku.") ||
            low.contains("komiku.") || low.contains("/api/artwork/") || low.contains("data:image/svg+xml")
    }

    private fun normalizeMediaId(raw: String): String {
        return raw.lowercase(Locale.US).replace(Regex("[^a-z0-9_-]+"), "-").trim('-').ifEmpty { "media" }
    }

    private fun parseScore(raw: String): Double {
        val num = raw.replace(Regex("[^0-9.]"), "").toDoubleOrNull()
        return if (num != null && num > 0.0 && num <= 10.0) ((num * 10).toInt() / 10.0) else 8.3
    }

    private fun normalizeStreamUrl(url: String): String {
        val trimmed = url.trim()
        return when {
            trimmed.startsWith("//") -> "https:$trimmed"
            trimmed.startsWith("http://") || trimmed.startsWith("https://") -> trimmed
            else -> ""
        }
    }

    private fun classifyStreamUrl(url: String): String {
        val low = url.lowercase(Locale.US)
        return when {
            low.isEmpty() -> "blocked"
            Regex("\\.(mp4|m3u8|webm)(\\?|\$)").containsMatchIn(low) || low.contains("pixeldrain.com/api/file") -> "video"
            Regex("blogger\\.com/video\\.g|ondesu|odcdn|odstream|yourupload|streamtape|dood").containsMatchIn(low) -> "blocked"
            else -> "iframe"
        }
    }

    private fun buildProxiedVideoUrl(url: String, ref: String = ""): String {
        val base = "/api/video-proxy?url=${encodeUrl(url)}"
        return if (ref.isNotEmpty()) "$base&ref=${encodeUrl(ref)}" else base
    }

    // -------------------------------------------------------------------------
    // HTTP Client & Response Writers
    // -------------------------------------------------------------------------
    private fun postAniList(query: String, variables: JSONObject?): JSONObject? {
        if (System.currentTimeMillis() < aniListCooldownUntilMs) return null
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL("https://graphql.anilist.co").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 6000
                readTimeout = 7000
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Accept", "application/json")
            }
            val payload = JSONObject().put("query", query)
            if (variables != null) payload.put("variables", variables)
            conn.outputStream.use { it.write(payload.toString().toByteArray(StandardCharsets.UTF_8)) }
            if (conn.responseCode == 429) {
                aniListCooldownUntilMs = System.currentTimeMillis() + 45_000L
                return null
            }
            if (conn.responseCode !in 200..299) return null
            val text = conn.inputStream.bufferedReader().readText()
            JSONObject(text)
        } catch (_: Exception) {
            null
        } finally {
            runCatching { conn?.disconnect() }
        }
    }

    private fun httpGetString(targetUrl: String, timeoutMs: Int): String? {
        var conn: HttpURLConnection? = null
        return try {
            val low = targetUrl.lowercase(Locale.US)
            conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = true
                setRequestProperty(
                    "User-Agent",
                    "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
                )
                setRequestProperty("Accept", "application/json, text/html, */*")
                if (low.contains("mangadex.org")) {
                    setRequestProperty("Origin", "https://mangadex.org")
                    setRequestProperty("Referer", "https://mangadex.org/")
                } else if (low.contains("comick.live")) {
                    setRequestProperty("Referer", "https://comick.live/")
                } else if (low.contains("weebcentral.com")) {
                    setRequestProperty("Referer", "https://weebcentral.com/")
                }
            }
            if (conn.responseCode !in 200..299) return null
            conn.inputStream.bufferedReader().readText()
        } catch (_: Exception) {
            null
        } finally {
            runCatching { conn?.disconnect() }
        }
    }

    private fun httpGetBytes(targetUrl: String, referer: String, timeoutMs: Int, useApiUa: Boolean = false): ImageBytes? {
        var conn: HttpURLConnection? = null
        return try {
            val isMangaDex = targetUrl.contains("mangadex.", ignoreCase = true)
            conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = true
                setRequestProperty(
                    "User-Agent",
                    if (isMangaDex || useApiUa) "soraka-tv/1.9 (https://soraka.tv)"
                    else "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
                )
                if (referer.isNotEmpty() && !isMangaDex) setRequestProperty("Referer", referer)
            }
            if (conn.responseCode !in 200..299) return null
            val ct = conn.contentType ?: "image/jpeg"
            val bytes = conn.inputStream.use { it.readBytes() }
            ImageBytes(ct, bytes)
        } catch (_: Exception) {
            null
        } finally {
            runCatching { conn?.disconnect() }
        }
    }

    // -------------------------------------------------------------------------
    // Online Human-Made Subtitles (Kitsu + Cinemeta -> OpenSubtitles v3 + Translate)
    // -------------------------------------------------------------------------
    private data class SubLangMeta(
        val code: String,
        val label: String,
        val native: String,
        val priority: Int
    )

    private fun normalizeSubLang(raw: String): SubLangMeta {
        val key = raw.trim().lowercase(Locale.US).replace(Regex("[^a-z]"), "")
        return when (key) {
            "ben", "bn", "bengali", "bangla" -> SubLangMeta("bn", "Bangla", "বাংলা", 100)
            "eng", "en", "english" -> SubLangMeta("en", "English", "English", 95)
            "hin", "hi", "hindi" -> SubLangMeta("hi", "Hindi", "हिन्दी", 90)
            "ind", "id" -> SubLangMeta("id", "Indonesian", "Bahasa Indonesia", 82)
            "ara", "ar" -> SubLangMeta("ar", "Arabic", "العربية", 80)
            "jpn", "ja" -> SubLangMeta("ja", "Japanese", "日本語", 78)
            "spa", "es" -> SubLangMeta("es", "Spanish", "Español", 75)
            "fra", "fre", "fr" -> SubLangMeta("fr", "French", "Français", 72)
            "por", "pob", "pt" -> SubLangMeta("pt", "Portuguese", "Português", 70)
            "deu", "ger", "de" -> SubLangMeta("de", "German", "Deutsch", 68)
            "ita", "it" -> SubLangMeta("it", "Italian", "Italiano", 65)
            "tur", "tr" -> SubLangMeta("tr", "Turkish", "Türkçe", 64)
            "vie", "vi" -> SubLangMeta("vi", "Vietnamese", "Tiếng Việt", 62)
            "kor", "ko" -> SubLangMeta("ko", "Korean", "한국어", 60)
            "zho", "chi", "zh" -> SubLangMeta("zh", "Chinese", "中文", 58)
            "rus", "ru" -> SubLangMeta("ru", "Russian", "Русский", 56)
            "tha", "th" -> SubLangMeta("th", "Thai", "ไทย", 54)
            "msa", "may", "ms" -> SubLangMeta("ms", "Malay", "Bahasa Melayu", 52)
            "urd", "ur" -> SubLangMeta("ur", "Urdu", "اردو", 50)
            else -> {
                val short = key.take(2).ifEmpty { "und" }
                val pretty = raw.trim().uppercase(Locale.US).take(12).ifEmpty { "Unknown" }
                SubLangMeta(short, pretty, pretty, 10)
            }
        }
    }

    private fun isAllowedPublicSubtitleUrl(rawUrl: String): Boolean {
        return try {
            val u = URL(rawUrl)
            if (u.protocol != "http" && u.protocol != "https") return false
            val host = (u.host ?: "").lowercase(Locale.US)
            if (host.isEmpty() || host == "localhost" || host.endsWith(".local")) return false
            if (host.startsWith("127.") || host.startsWith("10.") || host.startsWith("192.168.") ||
                host.startsWith("169.254.") || host == "::1" || host.startsWith("0.")
            ) return false
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun parseSubtitleSeason(rawTitle: String): Pair<String, Int> {
        var base = rawTitle
            .replace(Regex("""\[(?:Sub\s*Indo|Subtitle\s*Indonesia|Dub|Sub|Uncensored|TV|BD)\]""", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("""\((?:TV|Dub|Sub|Batch|Episode\s*\d+[^)]*)\)""", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("""\s+"""), " ")
            .trim()
        var season = 1
        val patterns = listOf(
            Regex("""\bSeason\s*0*(\d+)\b""", RegexOption.IGNORE_CASE),
            Regex("""\b(\d+)(?:nd|rd|th)\s+Season\b""", RegexOption.IGNORE_CASE),
            Regex("""\bS0*(\d+)\b""", RegexOption.IGNORE_CASE),
            Regex("""\bPart\s*0*(\d+)\b""", RegexOption.IGNORE_CASE)
        )
        for (p in patterns) {
            val m = p.find(base)
            if (m != null) {
                val n = m.groupValues[1].toIntOrNull()
                if (n != null && n in 1..30) {
                    season = n
                    base = base.replace(p, " ").replace(Regex("""[:\-–—]\s*$"""), "").replace(Regex("""\s+"""), " ").trim()
                    break
                }
            }
        }
        return Pair(base.ifEmpty { rawTitle }, season)
    }

    private fun resolveImdbForSubtitle(title: String, preferMovie: Boolean): Triple<String, String, String>? {
        val enc = encodeUrl(title)
        val candidates = ArrayList<Pair<Int, Triple<String, String, String>>>()

        val kitsuRaw = httpGetString("https://anime-kitsu.strem.fun/catalog/anime/kitsu-anime-list/search=$enc.json", 4200)
        if (!kitsuRaw.isNullOrBlank()) {
            runCatching {
                val metas = JSONObject(kitsuRaw).optJSONArray("metas") ?: JSONArray()
                for (i in 0 until min(metas.length(), 8)) {
                    val m = metas.optJSONObject(i) ?: continue
                    val imdb = m.optString("imdb_id", "").trim()
                    val name = m.optString("name", "").trim()
                    if (!Regex("^tt\\d+$", RegexOption.IGNORE_CASE).matches(imdb) || name.isEmpty()) continue
                    val kind = if (preferMovie && m.optString("type").equals("movie", true)) "movie" else "series"
                    candidates.add(Pair(scoreTitleMatch(title, name) + 6, Triple(imdb, name, kind)))
                }
            }
        }

        val kindEndpoints = listOf(
            Pair("series", "https://v3-cinemeta.strem.io/catalog/series/top/search=$enc.json"),
            Pair("movie", "https://v3-cinemeta.strem.io/catalog/movie/top/search=$enc.json")
        )
        for ((k, epUrl) in kindEndpoints) {
            val raw = httpGetString(epUrl, 4200) ?: continue
            runCatching {
                val metas = JSONObject(raw).optJSONArray("metas") ?: JSONArray()
                for (i in 0 until min(metas.length(), 8)) {
                    val m = metas.optJSONObject(i) ?: continue
                    val imdb = m.optString("id", "").trim()
                    val name = m.optString("name", "").trim()
                    if (!Regex("^tt\\d+$", RegexOption.IGNORE_CASE).matches(imdb) || name.isEmpty()) continue
                    val boost = if ((preferMovie && k == "movie") || (!preferMovie && k == "series")) 4 else 0
                    candidates.add(Pair(scoreTitleMatch(title, name) + boost, Triple(imdb, name, k)))
                }
            }
        }

        candidates.sortByDescending { it.first }
        val best = candidates.firstOrNull()
        return if (best != null && best.first >= 42) best.second else null
    }

    private fun fetchOpenSubtitlesV3(
        imdbId: String,
        kind: String,
        season: Int,
        episode: Int,
        displayTitle: String
    ): List<JSONObject> {
        val pathPart = if (kind == "movie") {
            "movie/${encodeUrl(imdbId)}.json"
        } else {
            "series/${encodeUrl(imdbId)}:$season:$episode.json"
        }
        val raw = httpGetString("https://opensubtitles-v3.strem.io/subtitles/$pathPart", 5500) ?: return emptyList()
        val list = ArrayList<JSONObject>()
        runCatching {
            val arr = JSONObject(raw).optJSONArray("subtitles") ?: JSONArray()
            for (i in 0 until arr.length()) {
                val row = arr.optJSONObject(i) ?: continue
                val subUrl = row.optString("url", "").trim()
                if (!isAllowedPublicSubtitleUrl(subUrl)) continue
                val lang = normalizeSubLang(row.optString("lang", "eng"))
                val rawFile = row.optString("subtitleFileName", "").ifBlank {
                    row.optString("movieReleaseName", "")
                }.trim()
                val fileName = rawFile.ifBlank { "$displayTitle S${season}E${episode} (${lang.label}).srt" }
                val format = when {
                    fileName.endsWith(".vtt", true) -> "vtt"
                    fileName.endsWith(".ass", true) || fileName.endsWith(".ssa", true) -> "ass"
                    else -> "srt"
                }
                val obj = JSONObject().apply {
                    put("id", "osv3-${row.optString("id", i.toString())}-${lang.code}")
                    put("title", rawFile.replace(Regex("""\.(srt|vtt|ass|ssa)$""", RegexOption.IGNORE_CASE), "").ifBlank { "$displayTitle · ${lang.label}" })
                    put("fileName", fileName)
                    put("languageCode", lang.code)
                    put("languageLabel", lang.label)
                    put("languageNative", lang.native)
                    put("url", subUrl)
                    put("source", "OpenSubtitles Community")
                    put("format", format)
                    put("season", season)
                    put("episode", episode)
                    put("isBestMatch", true)
                    put("_priority", lang.priority)
                }
                list.add(obj)
            }
        }
        return list
    }

    private fun searchOnlineSubtitlesJson(
        title: String,
        query: String,
        seasonOpt: Int?,
        episode: Int,
        mediaType: String,
        imdbIdParam: String
    ): String {
        val rawInput = query.ifBlank { title }
        val (baseTitle, parsedSeason) = parseSubtitleSeason(rawInput)
        val season = (seasonOpt ?: parsedSeason).coerceIn(1, 30)
        val preferMovie = mediaType.equals("movie", true)

        val resolved = if (Regex("^tt\\d+$", RegexOption.IGNORE_CASE).matches(imdbIdParam)) {
            Triple(imdbIdParam, baseTitle, if (preferMovie) "movie" else "series")
        } else {
            resolveImdbForSubtitle(baseTitle, preferMovie)
        }

        val collected = ArrayList<JSONObject>()
        if (resolved != null) {
            val primaryKind = if (preferMovie) "movie" else resolved.third
            collected.addAll(fetchOpenSubtitlesV3(resolved.first, primaryKind, season, episode, resolved.second))
            if (primaryKind == "series" && season > 1 && collected.size < 3) {
                collected.addAll(fetchOpenSubtitlesV3(resolved.first, "series", 1, episode, resolved.second))
            }
            if (collected.isEmpty()) {
                val altKind = if (primaryKind == "movie") "series" else "movie"
                collected.addAll(fetchOpenSubtitlesV3(resolved.first, altKind, 1, episode, resolved.second))
            }
        }

        val seenUrls = HashSet<String>()
        val deduped = collected.filter { seenUrls.add(it.optString("url")) }
            .sortedByDescending { it.optInt("_priority", 10) }
            .take(80)

        val langCounts = LinkedHashMap<String, JSONObject>()
        val tracksArr = JSONArray()
        for (t in deduped) {
            val code = t.optString("languageCode", "en")
            val existing = langCounts[code]
            if (existing != null) {
                existing.put("count", existing.optInt("count", 1) + 1)
            } else {
                langCounts[code] = JSONObject().apply {
                    put("code", code)
                    put("label", t.optString("languageLabel", "English"))
                    put("native", t.optString("languageNative", "English"))
                    put("count", 1)
                }
            }
            t.remove("_priority")
            tracksArr.put(t)
        }

        val langsArr = JSONArray().apply { langCounts.values.forEach { put(it) } }
        return JSONObject().apply {
            put("tracks", tracksArr)
            put("availableLanguages", langsArr)
            put("imdbId", resolved?.first ?: JSONObject.NULL)
            put("resolvedTitle", resolved?.second ?: baseTitle)
            put("season", season)
            put("episode", episode)
            put("sourcesQueried", JSONArray().put("OpenSubtitles Community"))
        }.toString()
    }

    private fun parseTimestampSec(raw: String): Double? {
        val parts = raw.trim().replace(',', '.').split(':')
        if (parts.size !in 2..3) return null
        val h = if (parts.size == 3) parts[0].toDoubleOrNull() ?: return null else 0.0
        val m = parts[if (parts.size == 3) 1 else 0].toDoubleOrNull() ?: return null
        val s = parts[if (parts.size == 3) 2 else 1].toDoubleOrNull() ?: return null
        return max(0.0, h * 3600.0 + m * 60.0 + s)
    }

    private fun cleanSubCueText(raw: String): String {
        return raw
            .replace(Regex("""\{\\[^}]*\}"""), "")
            .replace(Regex("""<[^>]+>"""), "")
            .replace("\\N", "\n")
            .replace("\\n", "\n")
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .lines()
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .joinToString("\n")
    }

    private fun fetchAndParseOnlineSubtitleJson(targetUrl: String): String? {
        val img = httpGetBytes(targetUrl, "", 9000) ?: return null
        if (img.bytes.size > 6 * 1024 * 1024) return null
        val rawBytes = if (img.bytes.size >= 2 && img.bytes[0] == 0x1f.toByte() && img.bytes[1] == 0x8b.toByte()) {
            runCatching { GZIPInputStream(ByteArrayInputStream(img.bytes)).use { it.readBytes() } }.getOrElse { img.bytes }
        } else {
            img.bytes
        }
        val text = String(rawBytes, StandardCharsets.UTF_8)
            .removePrefix("\uFEFF")
            .replace("\r\n", "\n")
            .replace("\r", "\n")

        val cues = ArrayList<Triple<Double, Double, String>>()
        val format = when {
            text.contains("[Script Info]", ignoreCase = true) || text.contains("\nDialogue:", ignoreCase = true) -> "ass"
            text.trimStart().startsWith("WEBVTT", ignoreCase = true) -> "vtt"
            else -> "srt"
        }

        if (format == "ass") {
            for (line in text.lines()) {
                val t = line.trim()
                if (!t.startsWith("Dialogue:", ignoreCase = true)) continue
                val payload = t.substring(9).trim()
                val parts = payload.split(',', limit = 10)
                if (parts.size < 10) continue
                val start = parseTimestampSec(parts[1]) ?: continue
                val end = parseTimestampSec(parts[2]) ?: continue
                val clean = cleanSubCueText(parts[9])
                if (end > start && clean.isNotEmpty()) cues.add(Triple(start, end, clean))
            }
        } else {
            for (block in text.split(Regex("""\n{2,}"""))) {
                val lines = block.lines().map { it.trim() }.filter { it.isNotEmpty() }
                if (lines.isEmpty()) continue
                val timeIdx = lines.indexOfFirst { it.contains("-->") }
                if (timeIdx < 0) continue
                val pieces = lines[timeIdx].split("-->")
                if (pieces.size < 2) continue
                val start = parseTimestampSec(pieces[0]) ?: continue
                val end = parseTimestampSec(pieces[1].trim().split(Regex("""\s+"""))[0]) ?: continue
                val clean = cleanSubCueText(lines.drop(timeIdx + 1).joinToString("\n"))
                if (end > start && clean.isNotEmpty()) cues.add(Triple(start, end, clean))
            }
        }

        if (cues.isEmpty()) return null
        cues.sortBy { it.first }
        val arr = JSONArray()
        for (c in cues) {
            arr.put(JSONObject().put("start", c.first).put("end", c.second).put("text", c.third))
        }
        return JSONObject()
            .put("cues", arr)
            .put("cueCount", arr.length())
            .put("format", format)
            .toString()
    }

    private fun translateSubtitleCuesJson(
        cuesArr: JSONArray,
        targetLang: String,
        sourceLang: String
    ): String {
        val rawLang = targetLang.trim()
        val lang = if (Regex("""^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$""").matches(rawLang)) rawLang else "bn"
        val sl = if (sourceLang.isBlank() || sourceLang == "local" || sourceLang == "und") "auto" else sourceLang.trim()
        val count = min(cuesArr.length(), 2200)
        val starts = DoubleArray(count)
        val ends = DoubleArray(count)
        val texts = Array(count) { "" }
        for (i in 0 until count) {
            val obj = cuesArr.optJSONObject(i) ?: continue
            starts[i] = obj.optDouble("start", 0.0)
            ends[i] = obj.optDouble("end", 0.0)
            texts[i] = obj.optString("text", "").trim().take(400)
        }

        fun normalizeDigits(s: String): String {
            val bases = intArrayOf(0x09E6, 0x0966, 0x0660, 0x06F0, 0x0E50, 0x1040, 0xFF10)
            val sb = StringBuilder(s.length)
            for (ch in s) {
                val c = ch.code
                var mapped = false
                for (b in bases) {
                    if (c in b..(b + 9)) {
                        sb.append(('0'.code + (c - b)).toChar())
                        mapped = true
                        break
                    }
                }
                if (!mapped) sb.append(ch)
            }
            return sb.toString()
        }

        fun callTranslate(payload: String, src: String): String? {
            // Primary: translate.googleapis.com
            var conn: HttpURLConnection? = null
            val primary = runCatching {
                val trUrl = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeUrl(src)}&tl=${encodeUrl(lang)}&dt=t"
                conn = (URL(trUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 7000
                    readTimeout = 9000
                    setRequestProperty("Content-Type", "application/x-www-form-urlencoded;charset=UTF-8")
                    setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36")
                }
                val body = "q=${encodeUrl(payload)}"
                conn!!.outputStream.use { it.write(body.toByteArray(StandardCharsets.UTF_8)) }
                if (conn!!.responseCode in 200..299) {
                    val respText = conn!!.inputStream.bufferedReader().readText()
                    val root = JSONArray(respText)
                    val segs = root.optJSONArray(0)
                    val full = StringBuilder()
                    if (segs != null) {
                        for (sIdx in 0 until segs.length()) {
                            val seg = segs.optJSONArray(sIdx)
                            if (seg != null) full.append(seg.optString(0, ""))
                        }
                    }
                    full.toString().takeIf { it.isNotBlank() }
                } else null
            }.getOrNull()
            runCatching { conn?.disconnect() }
            if (!primary.isNullOrBlank()) return primary

            // Backup: clients5.google.com
            var conn2: HttpURLConnection? = null
            val backup = runCatching {
                val trUrl2 = "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeUrl(src)}&tl=${encodeUrl(lang)}"
                conn2 = (URL(trUrl2).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 7000
                    readTimeout = 9000
                    setRequestProperty("Content-Type", "application/x-www-form-urlencoded;charset=UTF-8")
                    setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36")
                }
                val body = "q=${encodeUrl(payload)}"
                conn2!!.outputStream.use { it.write(body.toByteArray(StandardCharsets.UTF_8)) }
                if (conn2!!.responseCode in 200..299) {
                    val respText = conn2!!.inputStream.bufferedReader().readText()
                    val arr = JSONArray(respText)
                    val first = arr.opt(0)
                    when (first) {
                        is String -> first.takeIf { it.isNotBlank() }
                        is JSONArray -> first.optString(0, "").takeIf { it.isNotBlank() }
                        else -> null
                    }
                } else null
            }.getOrNull()
            runCatching { conn2?.disconnect() }
            return backup
        }

        val translated = texts.copyOf()
        var cursor = 0
        while (cursor < count) {
            val batchStart = cursor
            val batchLines = ArrayList<String>()
            var chars = 0
            while (cursor < count && batchLines.size < 18 && chars < 1350) {
                val line = texts[cursor].replace(Regex("""\r?\n+"""), " ⏎ ")
                batchLines.add(line)
                chars += line.length + 10
                cursor++
            }

            // Pass 1: Clean newline-separated text (exact 1:1 lines without corrupting markers)
            val plainOut = callTranslate(batchLines.joinToString("\n"), "auto")
            val splitPlain = plainOut?.split(Regex("""\r?\n"""))?.map { it.trim() }?.filter { it.isNotEmpty() }
            if (splitPlain != null && splitPlain.size == batchLines.size) {
                for (j in batchLines.indices) {
                    translated[batchStart + j] = splitPlain[j].replace(Regex("""\s*⏎\s*"""), "\n")
                }
                continue
            }

            // Pass 2: <<N>> indexed sentinels with localized-digit normalization
            val joined = batchLines.mapIndexed { idx, s -> "<<$idx>> $s" }.joinToString("\n")
            val markedOut = callTranslate(joined, sl)
            if (!markedOut.isNullOrBlank()) {
                val normFull = normalizeDigits(markedOut)
                val markerRe = Regex("""<<\s*(\d+)\s*>>""")
                val matches = markerRe.findAll(normFull).toList()
                for (mIdx in matches.indices) {
                    val cur = matches[mIdx]
                    val next = if (mIdx + 1 < matches.size) matches[mIdx + 1] else null
                    val localIdx = cur.groupValues[1].toIntOrNull() ?: continue
                    val slice = normFull.substring(cur.range.last + 1, next?.range?.first ?: normFull.length).trim()
                    if (localIdx in batchLines.indices && slice.isNotEmpty()) {
                        translated[batchStart + localIdx] = slice.replace(Regex("""\s*⏎\s*"""), "\n")
                    }
                }
            }
        }

        val outArr = JSONArray()
        for (i in 0 until count) {
            if (translated[i].isNotEmpty()) {
                outArr.put(JSONObject().put("start", starts[i]).put("end", ends[i]).put("text", translated[i]))
            }
        }
        return JSONObject()
            .put("cues", outArr)
            .put("targetLang", lang)
            .put("cueCount", outArr.length())
            .toString()
    }

    private fun defaultAdConfig(): JSONObject = JSONObject().apply {
        put("enabled", true)
        put("vipSkipsAds", true)
        put("minWatchSeconds", 15)
        put("rewardCreditsPerAd", 1)
    }

    private fun loadCustomization(userKey: String): JSONObject {
        val raw = prefs.getString("cust_$userKey", null)
        if (!raw.isNullOrBlank()) {
            runCatching { return JSONObject(raw) }
        }
        return JSONObject().apply {
            put("adCredits", 0)
            put("adsWatchedCount", 0)
            put("unlockedItems", JSONArray().put("badge:early-supporter"))
            put("updatedAtMs", 0L)
        }
    }

    private fun saveCustomization(userKey: String, obj: JSONObject) {
        prefs.edit().putString("cust_$userKey", obj.toString()).apply()
    }

    private fun jsonArrayContains(arr: JSONArray, valStr: String): Boolean {
        for (i in 0 until arr.length()) {
            if (arr.optString(i) == valStr) return true
        }
        return false
    }

    private fun buildArtworkSvg(title: String): String {
        val safe = title.take(32).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        return """<svg xmlns="http://www.w3.org/2000/svg" width="400" height="580" viewBox="0 0 400 580"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1a1030"/><stop offset="100%" stop-color="#050508"/></linearGradient></defs><rect width="400" height="580" fill="url(#g)"/><text x="24" y="510" fill="#c084fc" font-family="sans-serif" font-size="14" font-weight="700">SORAKA.TV</text><text x="24" y="540" fill="#ffffff" font-family="sans-serif" font-size="18" font-weight="800">$safe</text></svg>"""
    }

    private fun writeJson(out: OutputStream, status: Int, json: String) {
        writeResponse(out, status, "application/json; charset=utf-8", json.toByteArray(StandardCharsets.UTF_8))
    }

    private fun buildHeaderBlock(status: Int, contentType: String, extra: Map<String, String>): String {
        val reason = when (status) {
            200 -> "OK"
            204 -> "No Content"
            206 -> "Partial Content"
            400 -> "Bad Request"
            404 -> "Not Found"
            else -> "Error"
        }
        val sb = StringBuilder()
        sb.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n")
        sb.append("Content-Type: ").append(contentType).append("\r\n")
        sb.append("Access-Control-Allow-Origin: *\r\n")
        sb.append("Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS\r\n")
        sb.append("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, Range\r\n")
        sb.append("Access-Control-Allow-Private-Network: true\r\n")
        sb.append("Access-Control-Max-Age: 600\r\n")
        sb.append("Cross-Origin-Resource-Policy: cross-origin\r\n")
        sb.append("Connection: close\r\n")
        for ((k, v) in extra) {
            sb.append(k).append(": ").append(v).append("\r\n")
        }
        sb.append("\r\n")
        return sb.toString()
    }

    private fun writeResponse(
        out: OutputStream,
        status: Int,
        contentType: String,
        body: ByteArray,
        extra: Map<String, String> = emptyMap()
    ) {
        val headers = LinkedHashMap<String, String>(extra)
        headers["Content-Length"] = body.size.toString()
        out.write(buildHeaderBlock(status, contentType, headers).toByteArray(StandardCharsets.UTF_8))
        if (body.isNotEmpty()) out.write(body)
        out.flush()
    }

    private fun isoNow(): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date())
    }

    private fun isSuperAdminEmail(email: String?): Boolean {
        if (email.isNullOrBlank()) return false
        val clean = email.trim().lowercase(Locale.US)
        return clean == "mashiyatcat@gmail.com" || clean == "mashiyatuse@gmail.com"
    }

    private fun getLiveSyncBases(): List<String> {
        val list = mutableListOf<String>()
        val primary = BuildConfig.SORAKA_LIVE_URL.trim().trimEnd('/')
        val fallback = BuildConfig.SORAKA_FALLBACK_URL.trim().trimEnd('/')
        if (primary.startsWith("http")) list.add(primary)
        if (fallback.startsWith("http") && fallback != primary) list.add(fallback)
        return list
    }

    private fun relayToLiveServer(req: HttpRequest, out: OutputStream) {
        val queryStr = if (req.query.isNotEmpty()) {
            "?" + req.query.entries.joinToString("&") { (k, v) ->
                encodeUrl(k) + "=" + encodeUrl(v)
            }
        } else ""

        for (base in getLiveSyncBases()) {
            try {
                val targetUrl = URL(base + req.path + queryStr)
                val conn = targetUrl.openConnection() as HttpURLConnection
                conn.requestMethod = req.method
                conn.connectTimeout = 4500
                conn.readTimeout = 6500
                conn.instanceFollowRedirects = true

                for ((k, v) in req.headers) {
                    if (k.equals("host", true) || k.equals("content-length", true)) continue
                    conn.setRequestProperty(k, v)
                }

                if (req.body.isNotEmpty()) {
                    conn.doOutput = true
                    conn.outputStream.use { os ->
                        os.write(req.body)
                    }
                }

                val respCode = conn.responseCode
                if (respCode in 500..599) continue
                val isSuccess = respCode in 200..399
                val stream = if (isSuccess) conn.inputStream else (conn.errorStream ?: conn.inputStream)
                val respBytes = stream?.use { it.readBytes() } ?: ByteArray(0)
                val contentType = conn.contentType ?: "application/json; charset=utf-8"

                writeResponse(out, respCode, contentType, respBytes)
                return
            } catch (_: Exception) {
                // try next live base
            }
        }
        writeJson(out, 502, """{"error":"Live server relay temporarily unavailable"}""")
    }

    private fun decodeUrlComponent(s: String): String =
        runCatching { URLDecoder.decode(s, "UTF-8") }.getOrDefault(s)

    private fun encodeUrl(s: String): String =
        runCatching { URLEncoder.encode(s, "UTF-8") }.getOrDefault(s)
}
