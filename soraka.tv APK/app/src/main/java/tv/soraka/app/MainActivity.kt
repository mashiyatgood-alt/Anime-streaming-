package tv.soraka.app

import android.Manifest
import android.accounts.AccountManager
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.app.PictureInPictureParams
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.util.Rational
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.Keep
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.FilterInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {

    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var fullscreenContainer: FrameLayout
    private lateinit var splashOverlay: LinearLayout
    private lateinit var splashStatusText: TextView
    private lateinit var splashOptionsBtn: Button

    private val mainHandler = Handler(Looper.getMainLooper())
    private val probeExecutor = Executors.newSingleThreadExecutor()
    private lateinit var localServer: SorakaLocalServer

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var popupDialog: Dialog? = null
    private var activeUrl: String = BuildConfig.SORAKA_LIVE_URL
    private var splashHidden = false
    private var fallbackScreenShown = false
    @Volatile
    private var standaloneInterceptActive = false
    private val standaloneOriginHost: String by lazy {
        runCatching { Uri.parse(BuildConfig.SORAKA_LIVE_URL).host.orEmpty().lowercase() }
            .getOrDefault("")
    }

    private var pendingWebPermissionRequest: PermissionRequest? = null

    private val audioPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val pending = pendingWebPermissionRequest
            pendingWebPermissionRequest = null
            if (pending != null) {
                if (granted) {
                    runCatching { pending.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) }
                } else {
                    runCatching { pending.deny() }
                }
            }
        }

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) {
                scheduleSmartNotificationWorker()
            }
        }

    private val googleAccountPickerLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == Activity.RESULT_OK) {
                val chosenEmail = result.data
                    ?.getStringExtra(AccountManager.KEY_ACCOUNT_NAME)
                    .orEmpty()
                    .trim()
                if (chosenEmail.contains("@")) {
                    val derivedName = chosenEmail.substringBefore("@")
                    prefs().edit()
                        .putString("device_google_email", chosenEmail)
                        .putString("device_google_name", derivedName)
                        .putBoolean("device_google_optout", false)
                        .apply()
                    deliverDeviceGoogleAccountToWeb(chosenEmail, derivedName)
                }
            }
        }

    private val splashOptionsRunnable = Runnable {
        if (!splashHidden && !isFinishing) {
            splashOptionsBtn.visibility = View.VISIBLE
            splashStatusText.text = "Taking longer than usual. Tap below if needed."
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = Color.parseColor("#050508")
        window.navigationBarColor = Color.parseColor("#050508")
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        setContentView(R.layout.activity_main)

        swipeRefresh = findViewById(R.id.swipeRefresh)
        webView = findViewById(R.id.sorakaWebView)
        progressBar = findViewById(R.id.loadingProgress)
        fullscreenContainer = findViewById(R.id.fullscreenContainer)
        splashOverlay = findViewById(R.id.splashOverlay)
        splashStatusText = findViewById(R.id.splashStatusText)
        splashOptionsBtn = findViewById(R.id.splashOptionsBtn)

        splashOptionsBtn.setOnClickListener {
            showFallbackPage(
                code = null,
                reason = "Choose a live server, sign in with Google on the dev server, or set a custom URL."
            )
        }

        swipeRefresh.setColorSchemeColors(
            Color.parseColor("#d946ef"),
            Color.parseColor("#a855f7"),
            Color.parseColor("#7c3aed")
        )
        swipeRefresh.setProgressBackgroundColorSchemeColor(Color.parseColor("#0e0b16"))
        swipeRefresh.setOnChildScrollUpCallback { _, _ ->
            webView.scrollY > 0 || customView != null || fallbackScreenShown
        }
        swipeRefresh.setOnRefreshListener {
            if (isOnline()) {
                webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
                if (fallbackScreenShown) {
                    probeAndConnect(resolvePreferredUrl(intent))
                } else {
                    webView.reload()
                }
            } else {
                swipeRefresh.isRefreshing = false
            }
        }

        localServer = SorakaLocalServer(applicationContext, 47821)
        localServer.start()
        installServiceWorkerInterceptor()

        configureWebView(webView)
        registerBackNavigation()

        SorakaNotificationWorker.ensureChannels(applicationContext)
        ensureNotificationPermissionAndSchedule()

        val launchTarget = resolvePreferredUrl(intent)
        activeUrl = launchTarget
        applyCacheMode()
        probeAndConnect(launchTarget)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val nextUrl = resolveLaunchUrlFromIntent(intent)
        if (!nextUrl.isNullOrBlank() && nextUrl != webView.url) {
            activeUrl = nextUrl
            showSplash("Loading requested page...")
            webView.loadUrl(nextUrl)
        }
    }

    private fun prefs() = getSharedPreferences("soraka_prefs", Context.MODE_PRIVATE)

    private fun getSavedCustomUrl(): String {
        return prefs().getString("custom_live_url", "").orEmpty().trim()
    }

    private fun resolveLaunchUrlFromIntent(intent: Intent?): String? {
        val data = intent?.data ?: return null
        val scheme = data.scheme.orEmpty().lowercase()
        if (scheme == "https") return data.toString()
        if (scheme == "soraka") {
            val path = data.path.orEmpty()
            val query = data.encodedQuery?.let { "?$it" }.orEmpty()
            val base = getSavedCustomUrl().ifBlank { BuildConfig.SORAKA_LIVE_URL }
            return base.trimEnd('/') + path + query
        }
        return null
    }

    private fun resolvePreferredUrl(intent: Intent?): String {
        return resolveLaunchUrlFromIntent(intent)
            ?: getSavedCustomUrl().ifBlank { BuildConfig.SORAKA_LIVE_URL }
    }

    private fun showSplash(statusMessage: String) {
        splashHidden = false
        fallbackScreenShown = false
        splashStatusText.text = statusMessage
        splashOptionsBtn.visibility = View.GONE
        splashOverlay.visibility = View.VISIBLE
        mainHandler.removeCallbacks(splashOptionsRunnable)
        mainHandler.postDelayed(splashOptionsRunnable, 6000)
    }

    private fun hideSplash() {
        if (splashHidden) return
        splashHidden = true
        mainHandler.removeCallbacks(splashOptionsRunnable)
        splashOverlay.visibility = View.GONE
    }

    private fun showFallbackPage(code: Int?, reason: String) {
        fallbackScreenShown = true
        progressBar.visibility = View.GONE
        swipeRefresh.isRefreshing = false
        hideSplash()
        val encodedReason = Uri.encode(reason)
        val codeParam = code?.let { "&code=$it" }.orEmpty()
        webView.loadUrl("file:///android_asset/fallback.html?reason=$encodedReason$codeParam")
    }

    private fun checkHttpReachable(targetUrl: String): Pair<Boolean, Int> {
        var conn: HttpURLConnection? = null
        return try {
            val healthUrl = targetUrl.trimEnd('/') + "/api/health"
            val url = URL(healthUrl)
            conn = (url.openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "GET"
                connectTimeout = 4500
                readTimeout = 4500
                setRequestProperty(
                    "User-Agent",
                    "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
                )
                setRequestProperty("Accept", "application/json")
            }
            val code = conn.responseCode
            if (code != 200) {
                return Pair(false, code)
            }
            val body = conn.inputStream.bufferedReader().use { reader ->
                val buf = CharArray(2048)
                val n = reader.read(buf)
                if (n > 0) String(buf, 0, n) else ""
            }
            val ok = runCatching {
                val obj = JSONObject(body)
                obj.optBoolean("ok", false) || obj.optString("status").equals("ok", ignoreCase = true)
            }.getOrDefault(false)
            Pair(ok, code)
        } catch (_: Exception) {
            Pair(false, 0)
        } finally {
            try {
                conn?.disconnect()
            } catch (_: Exception) {
            }
        }
    }

    private fun hasDevSessionCookies(): Boolean {
        val raw = CookieManager.getInstance().getCookie(BuildConfig.SORAKA_FALLBACK_URL).orEmpty()
        return raw.contains("SID") || raw.contains("auth") || raw.contains("__")
    }

    private fun buildCleanUserAgent(rawUa: String, appendAppTag: Boolean): String {
        val cleaned = rawUa
            .replace("; wv", "")
            .replace(Regex("Version/\\d+\\.\\d+\\s*"), "")
            .replace(Regex("\\s{2,}"), " ")
            .trim()
        return if (appendAppTag) {
            "$cleaned SorakaTV-Android/${BuildConfig.VERSION_NAME}"
        } else {
            cleaned
        }
    }

    private fun installServiceWorkerInterceptor() {
        runCatching {
            ServiceWorkerController.getInstance().setServiceWorkerClient(
                object : ServiceWorkerClient() {
                    override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? {
                        return interceptStandaloneRequest(request)
                    }
                }
            )
        }
    }

    private class AutoDisconnectInputStream(
        input: InputStream,
        private val conn: HttpURLConnection
    ) : FilterInputStream(input) {
        override fun close() {
            try {
                super.close()
            } finally {
                runCatching { conn.disconnect() }
            }
        }
    }

    private fun interceptStandaloneRequest(request: WebResourceRequest?): WebResourceResponse? {
        if (!standaloneInterceptActive || request == null) return null
        val uri = request.url ?: return null
        val host = uri.host.orEmpty().lowercase()
        if (host.isEmpty() || host != standaloneOriginHost) return null

        val method = request.method.orEmpty().uppercase()
        if (method != "GET" && method != "HEAD") return null

        val encodedPath = uri.encodedPath.orEmpty().ifEmpty { "/" }
        val encodedQuery = uri.encodedQuery?.let { "?$it" }.orEmpty()
        val localTarget = "http://127.0.0.1:${localServer.port}$encodedPath$encodedQuery"

        return try {
            val conn = (URL(localTarget).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 15000
                readTimeout = 30000
                instanceFollowRedirects = false
                request.requestHeaders?.forEach { (k, v) ->
                    val lk = k.lowercase()
                    if (lk == "range" || lk == "accept" || lk == "if-none-match" || lk == "if-modified-since") {
                        setRequestProperty(k, v)
                    }
                }
            }
            val statusCode = conn.responseCode
            val reasonPhrase = conn.responseMessage?.takeIf { it.isNotBlank() } ?: when (statusCode) {
                200 -> "OK"
                204 -> "No Content"
                206 -> "Partial Content"
                400 -> "Bad Request"
                404 -> "Not Found"
                else -> "Error"
            }

            val rawCt = conn.contentType ?: "application/octet-stream"
            val mimeType = rawCt.substringBefore(';').trim().ifEmpty { "application/octet-stream" }
            val charsetMatch = Regex("charset=([^;\\s]+)", RegexOption.IGNORE_CASE).find(rawCt)
            val encoding = charsetMatch?.groupValues?.getOrNull(1)?.trim()
                ?: if (mimeType.startsWith("text/") || mimeType.contains("javascript") || mimeType.contains("json") || mimeType.contains("xml")) {
                    "utf-8"
                } else {
                    null
                }

            val respHeaders = LinkedHashMap<String, String>()
            conn.headerFields?.forEach { (k, vals) ->
                if (!k.isNullOrBlank() && !vals.isNullOrEmpty()) {
                    val lk = k.lowercase()
                    if (lk != "content-type" && lk != "transfer-encoding" && lk != "connection") {
                        respHeaders[k] = vals.joinToString(", ")
                    }
                }
            }
            respHeaders["Access-Control-Allow-Origin"] = BuildConfig.SORAKA_LIVE_URL.trimEnd('/')
            respHeaders["Access-Control-Allow-Credentials"] = "true"

            val rawStream = if (method == "HEAD") {
                runCatching { conn.disconnect() }
                ByteArrayInputStream(ByteArray(0))
            } else {
                val baseStream = if (statusCode in 200..399) {
                    conn.inputStream
                } else {
                    conn.errorStream ?: ByteArrayInputStream(ByteArray(0))
                }
                AutoDisconnectInputStream(baseStream, conn)
            }

            WebResourceResponse(
                mimeType,
                encoding,
                statusCode,
                reasonPhrase,
                respHeaders,
                rawStream
            )
        } catch (_: Exception) {
            null
        }
    }

    private fun launchStandaloneApp(statusMessage: String = "Opening soraka.tv...") {
        fallbackScreenShown = false
        standaloneInterceptActive = true
        // Serve the bundled app under the Firebase-authorized HTTPS origin so Google Sign-In
        // and Firestore work with zero auth/unauthorized-domain errors.
        val authorizedOrigin = BuildConfig.SORAKA_LIVE_URL.trimEnd('/') + "/"
        activeUrl = authorizedOrigin
        webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
        showSplash(statusMessage)
        webView.loadUrl(authorizedOrigin)
    }

    private fun probeAndConnect(primaryUrl: String) {
        fallbackScreenShown = false
        val savedCustom = getSavedCustomUrl()
        if (!isOnline()) {
            launchStandaloneApp("Offline mode — opening soraka.tv...")
            return
        }

        showSplash("Connecting to soraka.tv...")
        probeExecutor.execute {
            val extraBases = listOfNotNull(savedCustom.takeIf { it.isNotBlank() })
            // Keep bundled standalone assets automatically updated in background whenever live server responds
            Thread { runCatching { localServer.syncOtaAssetsFromLive(extraBases) } }.start()

            var chosenUrl = primaryUrl
            var (ok, code) = checkHttpReachable(primaryUrl)
            if (!ok && savedCustom.isBlank()) {
                val fallbackLive = BuildConfig.SORAKA_FALLBACK_URL.trim().trimEnd('/')
                if (fallbackLive.startsWith("http") && fallbackLive != primaryUrl.trimEnd('/')) {
                    val (fbOk, fbCode) = checkHttpReachable(fallbackLive)
                    if (fbOk) {
                        ok = true
                        code = fbCode
                        chosenUrl = fallbackLive
                    }
                }
            }

            mainHandler.post {
                if (isFinishing || isDestroyed) return@post
                if (ok) {
                    standaloneInterceptActive = false
                    activeUrl = chosenUrl
                    webView.loadUrl(chosenUrl)
                    return@post
                }

                // If the user explicitly configured a custom server URL that failed, show connection switcher
                if (savedCustom.isNotBlank() && primaryUrl == savedCustom) {
                    standaloneInterceptActive = false
                    showFallbackPage(
                        code = if (code > 0) code else null,
                        reason = "Saved custom server ($primaryUrl) is unavailable. Switch to the built-in app or update your URL."
                    )
                    return@post
                }

                // Remote public preview returned 503/unreachable -> launch built-in standalone soraka.tv app seamlessly on authorized HTTPS origin!
                launchStandaloneApp("Opening soraka.tv...")
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(target: WebView) {
        target.setBackgroundColor(Color.parseColor("#050508"))
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(target, true)
        }

        target.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(true)
            useWideViewPort = true
            loadWithOverviewMode = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            // Pure Chrome Mobile UA (no "; wv", no "Version/4.0", no custom tag) so Google OAuth works cleanly
            userAgentString = buildCleanUserAgent(userAgentString, appendAppTag = false)
        }
        suppressRequestedWithHeader(target.settings)

        target.addJavascriptInterface(SorakaBridge(), "SorakaAndroid")

        target.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                return interceptStandaloneRequest(request) ?: super.shouldInterceptRequest(view, request)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                progressBar.visibility = View.VISIBLE
                if (url?.startsWith("file:///android_asset/") == true) {
                    hideSplash()
                }
            }

            override fun onPageCommitVisible(view: WebView?, url: String?) {
                super.onPageCommitVisible(view, url)
                if (url?.startsWith("file:///android_asset/") == true) {
                    hideSplash()
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                progressBar.visibility = View.GONE
                swipeRefresh.isRefreshing = false
                try {
                    CookieManager.getInstance().flush()
                } catch (_: Exception) {
                }

                if (url.isNullOrBlank() || url.startsWith("file:///android_asset/")) {
                    hideSplash()
                    return
                }

                // Verify the loaded page actually rendered real DOM instead of a blank 503/black body
                view?.evaluateJavascript(
                    "(function(){try{var t=(document.body&&document.body.innerText||'').trim();if(t==='Service Unavailable'||t.length===0){return 'EMPTY:'+t;}return 'OK';}catch(e){return 'OK';}})()"
                ) { raw ->
                    val cleaned = raw.orEmpty().trim('"')
                    if (cleaned.startsWith("EMPTY:")) {
                        if (!standaloneInterceptActive) {
                            launchStandaloneApp("Opening soraka.tv...")
                        } else {
                            hideSplash()
                        }
                    } else {
                        hideSplash()
                    }
                }
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val full = uri.toString()
                if (full.startsWith("file:///android_asset/")) return false
                val host = uri.host.orEmpty().lowercase()
                val customHost = runCatching { Uri.parse(getSavedCustomUrl()).host?.lowercase() }.getOrNull()
                val isAppHost =
                    host == "localhost" ||
                    host == "127.0.0.1" ||
                    host.contains("run.app") ||
                    host.contains("soraka.tv") ||
                    host.contains("firebaseapp.com") ||
                    host.contains("web.app") ||
                    host.contains("accounts.google.com") ||
                    host.contains("aistudio.google.com") ||
                    host.contains("apis.google.com") ||
                    host.contains("gstatic.com") ||
                    host.contains("googleusercontent.com") ||
                    (!customHost.isNullOrBlank() && host == customHost)
                if (isAppHost) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    false
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                if (request?.isForMainFrame == true) {
                    val status = errorResponse?.statusCode ?: 500
                    if ((status >= 500 || status == 404) && !standaloneInterceptActive) {
                        launchStandaloneApp("Opening soraka.tv...")
                    }
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    progressBar.visibility = View.GONE
                    swipeRefresh.isRefreshing = false
                    if (!standaloneInterceptActive) {
                        launchStandaloneApp("Opening soraka.tv...")
                    } else {
                        val desc = error?.description?.toString().orEmpty()
                        showFallbackPage(
                            code = null,
                            reason = if (desc.isNotBlank()) "Connection error: $desc" else "Unable to load soraka.tv."
                        )
                    }
                }
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?
            ): Boolean {
                showFallbackPage(
                    code = null,
                    reason = "The display engine restarted. Tap Retry Live Server below to resume."
                )
                return true
            }
        }

        target.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (customView != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                customView = view
                customViewCallback = callback
                fullscreenContainer.addView(
                    view,
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                )
                fullscreenContainer.visibility = View.VISIBLE
                swipeRefresh.visibility = View.GONE
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                WindowInsetsControllerCompat(window, fullscreenContainer).apply {
                    hide(WindowInsetsCompat.Type.systemBars())
                    systemBarsBehavior =
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                }
            }

            override fun onHideCustomView() {
                exitFullscreenVideo()
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                val req = request ?: return
                mainHandler.post {
                    val wantsAudio = req.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    if (!wantsAudio) {
                        runCatching { req.deny() }
                        return@post
                    }
                    val granted = ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED
                    if (granted) {
                        runCatching { req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) }
                    } else {
                        pendingWebPermissionRequest?.let { runCatching { it.deny() } }
                        pendingWebPermissionRequest = req
                        audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    }
                }
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                val popupWebView = WebView(this@MainActivity).apply {
                    setBackgroundColor(Color.parseColor("#050508"))
                    isFocusable = true
                    isFocusableInTouchMode = true
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.databaseEnabled = true
                    settings.javaScriptCanOpenWindowsAutomatically = true
                    settings.setSupportMultipleWindows(true)
                    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                    // Pure Chrome Mobile UA (no "; wv", no "Version/4.0", no custom tag) for Google OAuth
                    settings.userAgentString = buildCleanUserAgent(settings.userAgentString, appendAppTag = false)
                    suppressRequestedWithHeader(settings)
                    CookieManager.getInstance().setAcceptCookie(true)
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                }

                val dialog = Dialog(this@MainActivity, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
                dialog.setContentView(popupWebView)
                dialog.window?.apply {
                    clearFlags(
                        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                            WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM
                    )
                    setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
                }
                popupWebView.webChromeClient = object : WebChromeClient() {
                    override fun onCloseWindow(window: WebView?) {
                        dialog.dismiss()
                    }
                }
                popupWebView.webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(
                        view: WebView?,
                        request: WebResourceRequest?
                    ): WebResourceResponse? {
                        return interceptStandaloneRequest(request) ?: super.shouldInterceptRequest(view, request)
                    }

                    override fun onPageFinished(view: WebView?, url: String?) {
                        runCatching { CookieManager.getInstance().flush() }
                    }

                    override fun shouldOverrideUrlLoading(
                        view: WebView?,
                        request: WebResourceRequest?
                    ): Boolean {
                        val u = request?.url?.toString().orEmpty()
                        if (u.startsWith("soraka://")) {
                            dialog.dismiss()
                            return true
                        }
                        return false
                    }
                }
                dialog.setOnDismissListener {
                    runCatching { CookieManager.getInstance().flush() }
                    popupWebView.destroy()
                    popupDialog = null
                }
                popupDialog = dialog
                dialog.show()
                transport.webView = popupWebView
                resultMsg.sendToTarget()
                return true
            }
        }
    }

    private fun suppressRequestedWithHeader(settings: WebSettings) {
        runCatching {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.REQUESTED_WITH_HEADER_ALLOW_LIST)) {
                WebSettingsCompat.setRequestedWithHeaderOriginAllowList(settings, emptySet())
            }
        }
    }

    private fun resolveDeviceGoogleEmailInternal(): String {
        if (prefs().getBoolean("device_google_optout", false)) return ""
        val saved = prefs().getString("device_google_email", "").orEmpty().trim()
        if (saved.contains("@")) return saved
        val detected = runCatching {
            AccountManager.get(this)
                .getAccountsByType("com.google")
                .firstOrNull { it.name.contains("@") }
                ?.name
                .orEmpty()
                .trim()
        }.getOrDefault("")
        if (detected.contains("@")) {
            val derivedName = detected.substringBefore("@")
            prefs().edit()
                .putString("device_google_email", detected)
                .putString("device_google_name", derivedName)
                .apply()
        }
        return detected
    }

    private fun deliverDeviceGoogleAccountToWeb(email: String, displayName: String) {
        val safeEmail = JSONObject.quote(email)
        val safeName = JSONObject.quote(displayName)
        val script =
            "window.__sorakaOnDeviceGoogleAccount && window.__sorakaOnDeviceGoogleAccount($safeEmail, $safeName);"
        mainHandler.post {
            runCatching { webView.evaluateJavascript(script, null) }
        }
    }

    private fun launchNativeGoogleAccountPicker() {
        runCatching {
            val intent = AccountManager.newChooseAccountIntent(
                null,
                null,
                arrayOf("com.google"),
                "Choose your Google account to sign in automatically to soraka.tv",
                null,
                null,
                null
            )
            googleAccountPickerLauncher.launch(intent)
        }
    }

    @Keep
    inner class SorakaBridge {
        @JavascriptInterface
        fun connectLocalApp() {
            mainHandler.post {
                launchStandaloneApp("Opening soraka.tv...")
            }
        }

        @JavascriptInterface
        fun getLocalUrl(): String = localServer.baseUrl

        @JavascriptInterface
        fun isStandaloneMode(): Boolean = standaloneInterceptActive

        @JavascriptInterface
        fun getDeviceGoogleEmail(): String = resolveDeviceGoogleEmailInternal()

        @JavascriptInterface
        fun getDeviceGoogleName(): String {
            val email = resolveDeviceGoogleEmailInternal()
            if (email.isBlank()) return ""
            return prefs().getString("device_google_name", "").orEmpty().ifBlank {
                email.substringBefore("@")
            }
        }

        @JavascriptInterface
        fun pickPhoneGoogleAccount() {
            mainHandler.post {
                prefs().edit().putBoolean("device_google_optout", false).apply()
                launchNativeGoogleAccountPicker()
            }
        }

        @JavascriptInterface
        fun clearDeviceGoogleAutoLogin() {
            prefs().edit().putBoolean("device_google_optout", true).apply()
        }

        @JavascriptInterface
        fun retryLive() {
            mainHandler.post {
                val url = getSavedCustomUrl().ifBlank { BuildConfig.SORAKA_LIVE_URL }
                probeAndConnect(url)
            }
        }

        @JavascriptInterface
        fun connectDevServer() {
            mainHandler.post {
                fallbackScreenShown = false
                standaloneInterceptActive = false
                activeUrl = BuildConfig.SORAKA_FALLBACK_URL
                showSplash("Opening Google Sign-In & Dev Server...")
                webView.loadUrl(BuildConfig.SORAKA_FALLBACK_URL)
            }
        }

        @JavascriptInterface
        fun openExternal() {
            mainHandler.post {
                val target = if (activeUrl.startsWith("https://")) activeUrl else BuildConfig.SORAKA_LIVE_URL
                try {
                    CustomTabsIntent.Builder().build().launchUrl(this@MainActivity, Uri.parse(target))
                } catch (_: Exception) {
                    runCatching {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(target)))
                    }
                }
            }
        }

        @JavascriptInterface
        fun getCustomUrl(): String = getSavedCustomUrl()

        @JavascriptInterface
        fun saveCustomUrl(raw: String) {
            mainHandler.post {
                val cleaned = raw.trim().let {
                    if (it.startsWith("https://") || it.startsWith("http://localhost")) it else "https://$it"
                }
                prefs().edit().putString("custom_live_url", cleaned).apply()
                probeAndConnect(cleaned)
            }
        }

        @JavascriptInterface
        fun clearCustomUrl() {
            mainHandler.post {
                prefs().edit().remove("custom_live_url").apply()
                probeAndConnect(BuildConfig.SORAKA_LIVE_URL)
            }
        }

        @JavascriptInterface
        fun getAppVersion(): String = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"

        @JavascriptInterface
        fun enterPictureInPicture(): Boolean {
            mainHandler.post {
                enterNativePipMode()
            }
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        }

        @JavascriptInterface
        fun saveNotificationPrefs(json: String) {
            runCatching {
                prefs().edit().putString("smart_notif_prefs_json", json).apply()
            }
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            mainHandler.post {
                ensureNotificationPermissionAndSchedule()
            }
        }
    }

    private fun ensureNotificationPermissionAndSchedule() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (granted) {
                scheduleSmartNotificationWorker()
            } else {
                runCatching {
                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
        } else {
            scheduleSmartNotificationWorker()
        }
    }

    private fun scheduleSmartNotificationWorker() {
        runCatching {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val req = PeriodicWorkRequestBuilder<SorakaNotificationWorker>(3, TimeUnit.HOURS)
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(applicationContext).enqueueUniquePeriodicWork(
                SorakaNotificationWorker.WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                req
            )
        }
    }

    private fun enterNativePipMode() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        if (isFinishing || isDestroyed) return
        runCatching {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
                .build()
            enterPictureInPictureMode(params)
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (customView != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            enterNativePipMode()
        }
    }

    private fun exitFullscreenVideo() {
        val current = customView ?: return
        fullscreenContainer.removeView(current)
        fullscreenContainer.visibility = View.GONE
        swipeRefresh.visibility = View.VISIBLE
        customViewCallback?.onCustomViewHidden()
        customView = null
        customViewCallback = null
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowInsetsControllerCompat(window, window.decorView)
            .show(WindowInsetsCompat.Type.systemBars())
    }

    private fun registerBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    customView != null -> exitFullscreenVideo()
                    popupDialog?.isShowing == true -> popupDialog?.dismiss()
                    webView.canGoBack() -> webView.goBack()
                    else -> {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        })
    }

    private fun applyCacheMode() {
        webView.settings.cacheMode = if (isOnline()) {
            WebSettings.LOAD_DEFAULT
        } else {
            WebSettings.LOAD_CACHE_ELSE_NETWORK
        }
    }

    private fun isOnline(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return true
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        applyCacheMode()
    }

    override fun onPause() {
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {
        }
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(splashOptionsRunnable)
        pendingWebPermissionRequest?.let { runCatching { it.deny() } }
        pendingWebPermissionRequest = null
        probeExecutor.shutdownNow()
        runCatching { localServer.stop() }
        popupDialog?.dismiss()
        webView.destroy()
        super.onDestroy()
    }
}
