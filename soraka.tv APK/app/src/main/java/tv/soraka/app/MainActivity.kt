package tv.soraka.app

import android.annotation.SuppressLint
import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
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
import androidx.annotation.Keep
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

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

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var popupDialog: Dialog? = null
    private var activeUrl: String = BuildConfig.SORAKA_LIVE_URL
    private var splashHidden = false
    private var fallbackScreenShown = false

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

        configureWebView(webView)
        registerBackNavigation()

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
            val url = URL(targetUrl)
            conn = (url.openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "GET"
                connectTimeout = 4500
                readTimeout = 4500
                setRequestProperty(
                    "User-Agent",
                    "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
                )
            }
            val code = conn.responseCode
            val ok = code in 200..399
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

    private fun probeAndConnect(primaryUrl: String) {
        fallbackScreenShown = false
        if (!isOnline()) {
            showSplash("Offline mode — opening cached content...")
            webView.settings.cacheMode = WebSettings.LOAD_CACHE_ONLY
            webView.loadUrl(primaryUrl)
            return
        }

        showSplash("Connecting to soraka.tv...")
        probeExecutor.execute {
            val (ok, code) = checkHttpReachable(primaryUrl)
            mainHandler.post {
                if (isFinishing || isDestroyed) return@post
                if (ok) {
                    activeUrl = primaryUrl
                    webView.loadUrl(primaryUrl)
                    return@post
                }

                // If primary (e.g. ais-pre) returned HTTP 503 / >=400, check whether user already has a dev session cookie
                if (primaryUrl == BuildConfig.SORAKA_LIVE_URL && hasDevSessionCookies()) {
                    activeUrl = BuildConfig.SORAKA_FALLBACK_URL
                    splashStatusText.text = "Switching to your signed-in dev session..."
                    webView.loadUrl(activeUrl)
                    return@post
                }

                if (code == 503) {
                    showFallbackPage(
                        code = 503,
                        reason = "Live share server returned HTTP 503 (app is not published yet). Tap Sign In & Open App below or enter a published URL."
                    )
                } else if (code >= 400) {
                    showFallbackPage(
                        code = code,
                        reason = "Server responded with HTTP $code. You can retry, sign in on the dev server, or set a custom URL."
                    )
                } else {
                    showFallbackPage(
                        code = null,
                        reason = "Could not reach server. Check your internet connection or switch servers below."
                    )
                }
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
            // Strip "; wv" so Google Sign-In works cleanly inside the app without disallowed_useragent
            val cleanUa = userAgentString.replace("; wv", "")
            userAgentString = "$cleanUa SorakaTV-Android/${BuildConfig.VERSION_NAME}"
        }

        target.addJavascriptInterface(SorakaBridge(), "SorakaAndroid")

        target.webViewClient = object : WebViewClient() {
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
                        if (activeUrl == BuildConfig.SORAKA_LIVE_URL && isOnline()) {
                            showFallbackPage(
                                code = 503,
                                reason = "Live server returned an empty or 503 response. Use Dev Server Sign-In or set a live URL."
                            )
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
                    if (status >= 500 || status == 404) {
                        showFallbackPage(
                            code = status,
                            reason = if (status == 503) {
                                "Shared preview server returned HTTP 503 (Service Unavailable). Publish the app or sign in via the Dev Server below."
                            } else {
                                "Server returned HTTP $status. Please retry or switch servers."
                            }
                        )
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
                    if (!isOnline()) {
                        showFallbackPage(
                            code = null,
                            reason = "You are currently offline and this page isn't cached yet."
                        )
                    } else {
                        val desc = error?.description?.toString().orEmpty()
                        showFallbackPage(
                            code = null,
                            reason = if (desc.isNotBlank()) "Connection error: $desc" else "Unable to connect to soraka.tv."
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

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                val popupWebView = WebView(this@MainActivity).apply {
                    setBackgroundColor(Color.parseColor("#050508"))
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.userAgentString = settings.userAgentString.replace("; wv", "")
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                }

                val dialog = Dialog(this@MainActivity, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
                dialog.setContentView(popupWebView)
                popupWebView.webChromeClient = object : WebChromeClient() {
                    override fun onCloseWindow(window: WebView?) {
                        dialog.dismiss()
                    }
                }
                popupWebView.webViewClient = object : WebViewClient() {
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

    @Keep
    inner class SorakaBridge {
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
                activeUrl = BuildConfig.SORAKA_FALLBACK_URL
                showSplash("Opening Google Sign-In & Dev Server...")
                webView.loadUrl(BuildConfig.SORAKA_FALLBACK_URL)
            }
        }

        @JavascriptInterface
        fun openExternal() {
            mainHandler.post {
                val target = if (activeUrl.startsWith("http")) activeUrl else BuildConfig.SORAKA_FALLBACK_URL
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
        probeExecutor.shutdownNow()
        popupDialog?.dismiss()
        webView.destroy()
        super.onDestroy()
    }
}
