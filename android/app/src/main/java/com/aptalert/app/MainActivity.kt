package com.aptalert.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.media.RingtoneManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.content.ClipData
import android.content.ClipboardManager
import android.util.Base64
import androidx.core.content.FileProvider
import java.io.File
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {
    companion object {
        const val EXTRA_HASH = "hash"
        private const val HOST = "appassets.androidplatform.net"
        private const val START_URL = "https://$HOST/assets/www/index.html"
        private const val DARK_BG = "#07090D"
        private const val DARK_NAV = "#0B0E14"
    }

    private lateinit var web: WebView
    // 안드로이드 15+ 는 화면이 상태바·내비게이션 바 아래까지 그려짐 → 그 자리를 채우는 띠
    private lateinit var statusSpacer: View
    private lateinit var navSpacer: View
    private lateinit var adContainer: FrameLayout
    private lateinit var billing: ProBilling
    private lateinit var ads: BannerAds
    private val executor = Executors.newFixedThreadPool(3)
    private var pendingPermissionCall: Int? = null
    private var pageReady = false
    private var pendingHash: String? = null

    private val permissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        (App.core(this).platform as AndroidPlatform).markPermissionAsked()
        pendingPermissionCall?.let { resolve(it, JSONObject().put("status", 200).put("data", JSONObject().put("granted", granted)).toString()) }
        pendingPermissionCall = null
    }

    // 알림음 선택 (휴대폰에 있는 알림음 목록)
    private var pendingSoundCall: Int? = null
    private val soundPicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val id = pendingSoundCall ?: return@registerForActivityResult
        pendingSoundCall = null
        val core = App.core(this)
        if (res.resultCode == RESULT_OK) {
            @Suppress("DEPRECATION")
            val uri: Uri? = res.data?.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
            val isDefault = uri == null || uri == Settings.System.DEFAULT_NOTIFICATION_URI
            val name = if (isDefault) "기본 알림음" else runCatching { RingtoneManager.getRingtone(this, uri)?.getTitle(this) }.getOrNull() ?: "선택한 알림음"
            Prefs.merge(core.store.settings, JSONObject().put("soundUri", if (isDefault) "" else uri.toString()).put("soundName", name).put("notiSound", true))
            core.store.save()
            (core.notifier as AndroidNotifier).ensureChannel()
        }
        resolve(id, JSONObject().put("status", 200).put("data", JSONObject().put("prefs", Prefs.get(core.store.settings))).toString())
    }

    private fun pickSound(id: Int) {
        val p = Prefs.get(App.core(this).store.settings)
        val current = p.optString("soundUri").takeIf { it.isNotEmpty() }?.let { Uri.parse(it) } ?: Settings.System.DEFAULT_NOTIFICATION_URI
        pendingSoundCall = id
        soundPicker.launch(
            Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
                .putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_NOTIFICATION)
                .putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "알림음 선택")
                .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
                .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
                .putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, current),
        )
    }

    /** 설정한 알림음 미리 듣기 */
    private var previewRingtone: android.media.Ringtone? = null
    private fun previewSound(id: Int) {
        val p = Prefs.get(App.core(this).store.settings)
        val uri = p.optString("soundUri").takeIf { it.isNotEmpty() }?.let { Uri.parse(it) } ?: Settings.System.DEFAULT_NOTIFICATION_URI
        val ok = runCatching {
            previewRingtone?.stop()
            previewRingtone = RingtoneManager.getRingtone(this, uri)?.also { it.play() }
            previewRingtone != null
        }.getOrDefault(false)
        resolve(id, JSONObject().put("status", if (ok) 200 else 500).put("data", JSONObject().put("ok", ok).put("error", "알림음을 재생할 수 없어요")).toString())
    }

    /** 상태바 색·글자 크기를 설정에 맞춤 */
    private fun applyAppearance(accentHex: String, dark: Boolean, textZoom: Int) {
        // 딥다크: 상태바도 배경과 같은 색 / 밝은 테마: 강조색
        runCatching { statusSpacer.setBackgroundColor(Color.parseColor(if (dark) DARK_BG else accentHex)) }
        navSpacer.setBackgroundColor(Color.parseColor(if (dark) DARK_NAV else "#FFFFFF"))
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false // 강조색 위 흰 아이콘
            isAppearanceLightNavigationBars = !dark
        }
        web.settings.textZoom = textZoom.coerceIn(70, 160)
        web.setBackgroundColor(Color.parseColor(if (dark) DARK_BG else "#F5F6F8"))
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val loader = WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            setBackgroundColor(Color.parseColor(DARK_BG))
            addJavascriptInterface(Bridge(), "AndroidBridge")
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    loader.shouldInterceptRequest(request.url)

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (request.url.host == HOST) return false
                    // 외부 링크(공공데이터포털 등)는 브라우저로 열기
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                    return true
                }

                override fun onPageFinished(view: WebView, url: String) {
                    pageReady = true
                    pendingHash?.let { navigate(it) }
                    pendingHash = null
                }
            }
        }
        statusSpacer = View(this).apply { setBackgroundColor(Color.parseColor(DARK_BG)) }
        navSpacer = View(this).apply { setBackgroundColor(Color.parseColor(DARK_NAV)) }
        // 웹 화면 위에 광고 배너를 겹쳐 둠 (하단 탭 바로 위)
        adContainer = FrameLayout(this)
        val content = FrameLayout(this).apply {
            addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
            addView(adContainer, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(statusSpacer, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0))
            addView(content, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
            addView(navSpacer, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0))
        }
        // 상태바·내비게이션 바·화면 노치·키보드 높이만큼 비워서 내용이 가려지지 않게
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            statusSpacer.layoutParams = statusSpacer.layoutParams.apply { height = bars.top }
            navSpacer.layoutParams = navSpacer.layoutParams.apply { height = maxOf(bars.bottom, ime.bottom) }
            if (::ads.isInitialized) ads.setImeOpen(ime.bottom > bars.bottom)
            v.setPadding(bars.left, 0, bars.right, 0)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        Prefs.get(App.core(this).store.settings).let { p ->
            val dark = when (p.optString("theme")) {
                "dark" -> true
                "light" -> false
                else -> (resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES
            }
            applyAppearance(Prefs.accentColor(p, dark), dark, p.optInt("fontScale", 100))
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })

        // PRO 결제 · 광고
        ads = BannerAds(this, adContainer, BuildConfig.ADMOB_BANNER_ID) { h ->
            runOnUiThread { web.evaluateJavascript("window.__adHeight && window.__adHeight($h)", null) }
        }
        billing = ProBilling(applicationContext, BuildConfig.PLAY_LICENSE_KEY) { pro -> runOnUiThread { onProChanged(pro) } }
        ads.setEnabled(!App.core(this).isPro())
        billing.refresh()

        pendingHash = intent.getStringExtra(EXTRA_HASH)
        web.loadUrl(START_URL)
    }

    private fun onProChanged(pro: Boolean) {
        ads.setEnabled(!pro)
        if (pageReady) web.evaluateJavascript("window.__proChanged && window.__proChanged($pro)", null)
    }

    override fun onResume() {
        super.onResume()
        if (::ads.isInitialized) ads.resume()
        // 결제 대기(편의점 결제 등)가 끝났거나 환불됐는지 다시 확인
        if (::billing.isInitialized) billing.refresh()
    }

    override fun onPause() {
        if (::ads.isInitialized) ads.pause()
        super.onPause()
    }

    /** 카드 이미지(PNG) 공유: 캐시 폴더에 저장 → FileProvider 주소로 공유 화면 */
    private fun shareImage(base64Png: String, fileName: String, text: String): Boolean = runCatching {
        val dir = File(cacheDir, "shared").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() } // 지난 공유 이미지 정리
        val safe = fileName.replace(Regex("[^\\p{L}\\p{N}._-]"), "_").take(60).ifBlank { "share" }
        val file = File(dir, if (safe.endsWith(".png")) safe else "$safe.png")
        file.writeBytes(Base64.decode(base64Png.substringAfter("base64,"), Base64.DEFAULT))
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "image/png"
            putExtra(Intent.EXTRA_STREAM, uri)
            if (text.isNotBlank()) putExtra(Intent.EXTRA_TEXT, text)
            clipData = ClipData.newRawUri("", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        runOnUiThread { startActivity(Intent.createChooser(send, "카드 이미지 공유")) }
        true
    }.getOrDefault(false)

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.getStringExtra(EXTRA_HASH)?.let { if (pageReady) navigate(it) else pendingHash = it }
    }

    private fun navigate(hash: String) {
        web.evaluateJavascript("window.__navigate && window.__navigate(${JSONObject.quote(hash)})", null)
    }

    private fun resolve(id: Int, json: String) {
        runOnUiThread { web.evaluateJavascript("window.__bridgeResolve($id, ${JSONObject.quote(json)})", null) }
    }

    inner class Bridge {
        /** PRO 여부 (웹 isPro()가 사용) */
        @JavascriptInterface
        fun isPro(): Boolean = App.core(this@MainActivity).isPro()

        @JavascriptInterface
        fun copyText(text: String): Boolean = runCatching {
            getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("실거래", text))
            true
        }.getOrDefault(false)

        @JavascriptInterface
        fun shareImage(base64Png: String, fileName: String, text: String): Boolean = this@MainActivity.shareImage(base64Png, fileName, text)

        /** 웹 하단 탭 바 높이(CSS px) → 광고를 그 위에 붙임 */
        @JavascriptInterface
        fun setAdBottom(cssPx: Int) {
            runOnUiThread { if (::ads.isInitialized) ads.setBottom(cssPx) }
        }

        @JavascriptInterface
        fun setAppearance(accentHex: String, dark: Boolean, textZoom: Int) {
            runOnUiThread { applyAppearance(accentHex, dark, textZoom) }
        }

        @JavascriptInterface
        fun request(id: Int, method: String, path: String, body: String) {
            if (path.startsWith("/api/push/subscribe")) {
                runOnUiThread { requestNotificationPermission(id) }
                return
            }
            if (path.startsWith("/api/app/preview-sound")) {
                runOnUiThread { previewSound(id) }
                return
            }
            if (path.startsWith("/api/app/pick-sound")) {
                runOnUiThread { pickSound(id) }
                return
            }
            if (path.startsWith("/api/app/pro")) {
                val ok = { o: JSONObject -> resolve(id, JSONObject().put("status", 200).put("data", o).toString()) }
                when {
                    path.startsWith("/api/app/pro/buy") -> runOnUiThread { billing.buy(this@MainActivity) { r -> ok(r.put("status", billing.status())) } }
                    path.startsWith("/api/app/pro/restore") -> billing.refresh { st -> ok(st) }
                    else -> ok(billing.status().put("adPrivacyOptions", ads.privacyOptionsRequired))
                }
                return
            }
            if (path.startsWith("/api/app/ad-privacy")) {
                runOnUiThread { ads.showPrivacyOptions() }
                resolve(id, JSONObject().put("status", 200).put("data", JSONObject().put("ok", true)).toString())
                return
            }
            executor.execute { resolve(id, App.core(this@MainActivity).api.handle(method, path, body)) }
        }
    }

    private fun requestNotificationPermission(id: Int) {
        val needs = Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (!needs) {
            val granted = App.core(this).platform.notifyPermission() == "granted"
            resolve(id, JSONObject().put("status", 200).put("data", JSONObject().put("granted", granted)).toString())
            return
        }
        pendingPermissionCall = id
        permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    override fun onDestroy() {
        if (::ads.isInitialized) ads.destroy()
        if (::billing.isInitialized) billing.close()
        executor.shutdown()
        super.onDestroy()
    }
}
