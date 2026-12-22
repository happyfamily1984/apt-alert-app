package com.aptalert.app

import android.app.Activity
import android.util.Log
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import com.google.android.gms.ads.AdListener
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.MobileAds
import com.google.android.ump.ConsentInformation
import com.google.android.ump.ConsentRequestParameters
import com.google.android.ump.UserMessagingPlatform
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 무료 버전 광고 배너 (AdMob 적응형 배너). PRO면 만들지 않고, PRO로 바뀌면 바로 제거.
 *
 * WebView 위에 겹쳐 놓고, 웹 화면의 하단 탭 바로 위(= 목록 아래)에 붙인다.
 * 웹은 setBottom()으로 탭 바 높이를 알려 주고, 광고 높이는 onHeight로 받아 그만큼 목록 아래를 비운다.
 */
class BannerAds(
    private val activity: Activity,
    private val container: FrameLayout,
    private val unitId: String,
    /** 광고 높이(CSS px). 광고가 없으면 0 */
    private val onHeight: (Int) -> Unit,
) {
    companion object {
        private const val TAG = "BannerAds"
        /** 광고 위아래 여백(dp). 웹은 광고 높이 + 여백×2 만큼 하단 영역을 비워 둠 */
        const val GAP_DP = 4
    }

    private val consent: ConsentInformation = UserMessagingPlatform.getConsentInformation(activity)
    private val sdkStarted = AtomicBoolean(false)
    private var adView: AdView? = null
    private var enabled = false
    private var bottomCssPx = 0
    private var imeOpen = false
    private var failed = false
    private val density get() = activity.resources.displayMetrics.density

    /** 개인정보 옵션(유럽 등 동의가 필요한 지역)을 보여줘야 하는지 */
    val privacyOptionsRequired: Boolean
        get() = consent.privacyOptionsRequirementStatus == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED

    /** 광고 켜기/끄기 (무료면 true, PRO면 false) */
    fun setEnabled(on: Boolean) {
        if (on == enabled) return
        enabled = on
        if (!on) { destroy(); return }
        // 동의가 필요한 지역이면 Google 동의 화면(UMP)을 먼저 보여 줌
        consent.requestConsentInfoUpdate(activity, ConsentRequestParameters.Builder().build(), {
            UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity) { err ->
                if (err != null) Log.w(TAG, "consent: ${err.message}")
                if (consent.canRequestAds()) start()
            }
        }, { err ->
            Log.w(TAG, "consent update: ${err.message}")
            if (consent.canRequestAds()) start()
        })
        if (consent.canRequestAds()) start()
    }

    fun showPrivacyOptions() = UserMessagingPlatform.showPrivacyOptionsForm(activity) { err ->
        if (err != null) Log.w(TAG, "privacy options: ${err.message}")
    }

    private fun start() = activity.runOnUiThread {
        if (!enabled) return@runOnUiThread
        if (sdkStarted.compareAndSet(false, true)) {
            Thread { MobileAds.initialize(activity) {} }.start()
        }
        if (adView != null) return@runOnUiThread
        container.post { load() }
    }

    private fun load() {
        if (!enabled || adView != null) return
        // 고정 배너 320x50 (화면 내용·설정 토글을 가리지 않게 작은 크기로 고정)
        val ad = AdView(activity).apply {
            adUnitId = unitId
            setAdSize(AdSize.BANNER)
            adListener = object : AdListener() {
                override fun onAdLoaded() { failed = false; report() }
                override fun onAdFailedToLoad(e: LoadAdError) {
                    Log.w(TAG, "load failed: ${e.code} ${e.message}")
                    failed = true
                    report()
                }
            }
        }
        adView = ad
        container.addView(ad, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL))
        applyPosition()
        report() // 광고가 뜨기 전부터 자리를 확보 → 나중에 내용이 밀리거나 겹치지 않음
        ad.loadAd(AdRequest.Builder().build())
    }

    /** 웹 하단 탭 바 높이(CSS px). 광고는 그 바로 위에 붙음 */
    fun setBottom(cssPx: Int) {
        bottomCssPx = cssPx.coerceAtLeast(0)
        applyPosition()
    }

    /** 키보드가 올라오면 광고를 숨김 (입력칸을 가리지 않게) */
    fun setImeOpen(open: Boolean) {
        if (imeOpen == open) return
        imeOpen = open
        applyPosition()
        report()
    }

    private fun applyPosition() {
        val ad = adView ?: return
        (ad.layoutParams as? FrameLayout.LayoutParams)?.let {
            it.bottomMargin = ((bottomCssPx + GAP_DP) * density).toInt()
            ad.layoutParams = it
        }
        ad.visibility = if (imeOpen) View.GONE else View.VISIBLE
    }

    private fun report() {
        val ad = adView
        // 웹에 알려 주는 값 = 광고 영역 높이(CSS px): 50 + 위아래 여백. 광고가 없거나 실패하면 0
        onHeight(if (ad == null || imeOpen || failed) 0 else AdSize.BANNER.height + GAP_DP * 2)
    }

    fun pause() = adView?.pause()
    fun resume() = adView?.resume()

    fun destroy() {
        adView?.let { container.removeView(it); it.destroy() }
        adView = null
        failed = false
        onHeight(0)
    }
}
