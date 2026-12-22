package com.aptalert.app

import android.app.Activity
import android.content.Context
import android.util.Base64
import android.util.Log
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import org.json.JSONObject
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

/**
 * Google Play 인앱결제: PRO 평생 이용권(관리형 상품 pro_unlock, 2,900원).
 *
 * - 구매 확인(PURCHASED) → 승인(acknowledge) → Core.setPro(true)
 * - 앱을 열 때마다 구매 내역을 다시 확인 → 환불·취소되면 무료로 되돌림
 * - 결제 대기(편의점 결제 등 PENDING)는 완료될 때까지 PRO로 바꾸지 않음
 * - billing.properties 의 licenseKey(Play Console → 수익 창출 설정 → 라이선스)를 넣으면 구매 서명도 검증
 */
class ProBilling(
    private val ctx: Context,
    private val licenseKey: String,
    /** PRO 상태가 바뀌면 호출 (UI 스레드 아님) */
    private val onProChanged: (Boolean) -> Unit,
) : PurchasesUpdatedListener {
    companion object {
        const val PRODUCT_ID = "pro_unlock"
        private const val TAG = "ProBilling"
    }

    private val core get() = App.core(ctx)

    private val client: BillingClient = BillingClient.newBuilder(ctx)
        .setListener(this)
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .build()

    @Volatile private var product: ProductDetails? = null
    @Volatile var pending = false
        private set
    @Volatile var lastError: String? = null
        private set
    private var buyCallback: ((JSONObject) -> Unit)? = null

    private fun connected(then: () -> Unit, failed: (String) -> Unit) {
        if (client.isReady) { then(); return }
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                if (result.responseCode == BillingClient.BillingResponseCode.OK) then()
                else failed(message(result))
            }

            override fun onBillingServiceDisconnected() { /* 자동 재연결 */ }
        })
    }

    /** 현재 상태 {pro, price, pending, available, error} */
    fun status(): JSONObject = JSONObject()
        .put("pro", core.isPro())
        .put("price", product?.let { priceOf(it) } ?: JSONObject.NULL)
        .put("pending", pending)
        .put("available", product != null)
        .put("error", lastError ?: JSONObject.NULL)

    private fun priceOf(p: ProductDetails): String? =
        p.oneTimePurchaseOfferDetailsList?.firstOrNull()?.formattedPrice ?: p.oneTimePurchaseOfferDetails?.formattedPrice

    /** 상품 정보 + 구매 내역 새로 확인 */
    fun refresh(done: ((JSONObject) -> Unit)? = null) {
        connected({
            val params = QueryProductDetailsParams.newBuilder().setProductList(
                listOf(
                    QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(PRODUCT_ID).setProductType(BillingClient.ProductType.INAPP).build(),
                ),
            ).build()
            client.queryProductDetailsAsync(params) { r, res ->
                if (r.responseCode == BillingClient.BillingResponseCode.OK) {
                    product = res.productDetailsList.firstOrNull { it.productId == PRODUCT_ID }
                    lastError = if (product == null) "Play 스토어에 PRO 상품이 아직 등록되지 않았어요" else null
                } else {
                    lastError = message(r)
                }
                queryPurchases { done?.invoke(status()) }
            }
        }, { e -> lastError = e; done?.invoke(status()) })
    }

    private fun queryPurchases(done: () -> Unit) {
        client.queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
        ) { r, purchases ->
            if (r.responseCode == BillingClient.BillingResponseCode.OK) handle(purchases, authoritative = true)
            done()
        }
    }

    /** 구매 화면 띄우기. 결과: {result: purchased|pending|canceled|owned|error, message} */
    fun buy(activity: Activity, done: (JSONObject) -> Unit) {
        val p = product
        if (p == null) {
            refresh { st ->
                if (product != null) activity.runOnUiThread { buy(activity, done) }
                else done(JSONObject().put("result", "error").put("message", st.optString("error", "결제를 준비하지 못했어요")))
            }
            return
        }
        connected({
            buyCallback = done
            val params = BillingFlowParams.newBuilder().setProductDetailsParamsList(
                listOf(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(p).build()),
            ).build()
            val r = activity.runCatching { client.launchBillingFlow(this, params) }.getOrNull()
            if (r == null || r.responseCode != BillingClient.BillingResponseCode.OK) {
                buyCallback = null
                if (r?.responseCode == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
                    queryPurchases { done(JSONObject().put("result", "owned").put("message", "이미 구매하셨어요. PRO를 복원했어요")) }
                } else {
                    done(JSONObject().put("result", "error").put("message", r?.let { message(it) } ?: "결제 화면을 열지 못했어요"))
                }
            }
        }, { e -> done(JSONObject().put("result", "error").put("message", e)) })
    }

    override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
        val cb = buyCallback
        buyCallback = null
        val out = JSONObject()
        when (result.responseCode) {
            BillingClient.BillingResponseCode.OK -> {
                handle(purchases.orEmpty(), authoritative = false)
                when {
                    core.isPro() -> out.put("result", "purchased").put("message", "PRO가 적용됐어요. 감사합니다!")
                    pending -> out.put("result", "pending").put("message", "결제가 완료되면 PRO가 자동으로 적용돼요")
                    else -> out.put("result", "error").put("message", "구매를 확인하지 못했어요")
                }
            }
            BillingClient.BillingResponseCode.USER_CANCELED -> out.put("result", "canceled").put("message", "결제를 취소했어요")
            BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED -> {
                queryPurchases { cb?.invoke(JSONObject().put("result", "owned").put("message", "이미 구매하셨어요. PRO를 복원했어요")) }
                return
            }
            else -> out.put("result", "error").put("message", message(result))
        }
        cb?.invoke(out)
    }

    /**
     * @param authoritative 전체 구매 내역 조회 결과면 true → PRO 구매가 없으면 무료로 되돌림(환불·취소)
     */
    private fun handle(purchases: List<Purchase>, authoritative: Boolean) {
        val mine = purchases.filter { PRODUCT_ID in it.products }
        val bought = mine.firstOrNull { it.purchaseState == Purchase.PurchaseState.PURCHASED && verified(it) }
        pending = bought == null && mine.any { it.purchaseState == Purchase.PurchaseState.PENDING }
        if (bought != null) {
            if (!bought.isAcknowledged) {
                // 3일 안에 승인하지 않으면 Google이 자동 환불함
                client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(bought.purchaseToken).build()) { r ->
                    if (r.responseCode != BillingClient.BillingResponseCode.OK) Log.w(TAG, "acknowledge failed: ${message(r)}")
                }
            }
            if (core.setPro(true)) onProChanged(true)
        } else if (authoritative) {
            if (core.setPro(false)) onProChanged(false)
        }
    }

    /** 구매 서명 검증 (라이선스 키를 넣은 경우에만) */
    private fun verified(p: Purchase): Boolean {
        if (licenseKey.isBlank()) return true
        return runCatching {
            val key = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(Base64.decode(licenseKey, Base64.DEFAULT)))
            Signature.getInstance("SHA1withRSA").run {
                initVerify(key)
                update(p.originalJson.toByteArray())
                verify(Base64.decode(p.signature, Base64.DEFAULT))
            }
        }.getOrElse { Log.w(TAG, "signature check failed", it); false }
    }

    private fun message(r: BillingResult): String = when (r.responseCode) {
        BillingClient.BillingResponseCode.BILLING_UNAVAILABLE -> "이 기기에서는 Google Play 결제를 쓸 수 없어요"
        BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE,
        BillingClient.BillingResponseCode.SERVICE_DISCONNECTED,
        BillingClient.BillingResponseCode.NETWORK_ERROR -> "Google Play에 연결하지 못했어요. 잠시 후 다시 시도해 주세요"
        BillingClient.BillingResponseCode.ITEM_UNAVAILABLE -> "PRO 상품을 지금 구매할 수 없어요"
        else -> r.debugMessage.ifBlank { "결제 오류 (${r.responseCode})" }
    }

    fun close() = runCatching { client.endConnection() }
}
