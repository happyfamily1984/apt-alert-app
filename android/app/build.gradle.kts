import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// 서명 정보: android/keystore.properties 또는 환경변수(CI). 없으면 디버그 키로 서명.
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun signingValue(name: String): String? = keystoreProps.getProperty(name) ?: System.getenv("ANDROID_${name.uppercase()}")

android {
    namespace = "com.aptalert.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.aptalert.app"
        minSdk = 26
        targetSdk = 36
        versionCode = (System.getenv("VERSION_CODE") ?: "20").toInt()
        versionName = System.getenv("VERSION_NAME") ?: "1.5.1"

        // 기본 중계 서버 주소: 환경변수 PROXY_URL 또는 android/proxy.properties 의 url=
        val proxyProps = Properties().apply {
            val f = rootProject.file("proxy.properties")
            if (f.exists()) f.inputStream().use { load(it) }
        }
        val proxyUrl = System.getenv("PROXY_URL")?.takeIf { it.isNotBlank() } ?: proxyProps.getProperty("url", "")
        val proxyToken = System.getenv("PROXY_TOKEN")?.takeIf { it.isNotBlank() } ?: proxyProps.getProperty("token", "")
        buildConfigField("String", "PROXY_URL", "\"${proxyUrl.trim()}\"")
        buildConfigField("String", "PROXY_TOKEN", "\"${proxyToken.trim()}\"")

        // AdMob: android/ads.properties (appId=, bannerId=) 또는 환경변수 ADMOB_APP_ID / ADMOB_BANNER_ID.
        // 없으면 Google 공식 '테스트 광고' ID → 수익이 나지 않으므로 출시 전에 꼭 실제 ID를 넣을 것
        val adsProps = Properties().apply {
            val f = rootProject.file("ads.properties")
            if (f.exists()) f.inputStream().use { load(it) }
        }
        fun adsValue(env: String, key: String, test: String) =
            System.getenv(env)?.takeIf { it.isNotBlank() } ?: adsProps.getProperty(key)?.trim()?.takeIf { it.isNotBlank() } ?: test
        val admobAppId = adsValue("ADMOB_APP_ID", "appId", "ca-app-pub-3940256099942544~3347511713")
        val admobBannerId = adsValue("ADMOB_BANNER_ID", "bannerId", "ca-app-pub-3940256099942544/9214589741")
        manifestPlaceholders["admobAppId"] = admobAppId
        buildConfigField("String", "ADMOB_BANNER_ID", "\"$admobBannerId\"")
        buildConfigField("boolean", "ADS_TEST_IDS", (admobBannerId.startsWith("ca-app-pub-3940256099942544")).toString())

        // Play 인앱결제 구매 서명 검증용 공개키 (Play Console → 수익 창출 설정 → 라이선스). 없으면 검증 생략
        val licenseKey = System.getenv("PLAY_LICENSE_KEY")?.takeIf { it.isNotBlank() } ?: adsProps.getProperty("playLicenseKey", "").trim()
        buildConfigField("String", "PLAY_LICENSE_KEY", "\"$licenseKey\"")
    }

    signingConfigs {
        create("release") {
            val store = signingValue("storeFile")
            if (store != null && file(store).exists()) {
                storeFile = file(store)
                storePassword = signingValue("storePassword")
                keyAlias = signingValue("keyAlias")
                keyPassword = signingValue("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            val release = signingConfigs.getByName("release")
            signingConfig = if (release.storeFile != null) release else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures { buildConfig = true }

    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/webassets"))
    lint { abortOnError = false }
}

kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

// 웹 UI(public/)와 시군구 목록(shared/)을 앱 assets/www 로 복사 → 웹/앱이 같은 화면을 사용
val copyWebAssets by tasks.registering(Sync::class) {
    from(rootProject.file("../public")) { exclude("sw.js", "manifest.webmanifest") }
    from(rootProject.file("../shared/regions.json"))
    into(layout.buildDirectory.dir("generated/webassets/www"))
}
tasks.named("preBuild") { dependsOn(copyWebAssets) }

configurations.all {
    resolutionStrategy {
        force("androidx.fragment:fragment:1.9.2")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    // PRO 평생 이용권 (Google Play 인앱결제)
    implementation("com.android.billingclient:billing:8.3.0")
    // 무료 버전 광고 (AdMob) + 동의 관리(UMP)
    implementation("com.google.android.gms:play-services-ads:25.6.0")
    implementation("com.google.android.ump:user-messaging-platform:3.2.0")
    // Play Console '오래된 SDK' 경고 대응: play-services-basement(결제·광고 SDK)가 끌어오는 fragment 1.1.0 → 1.9.2
    implementation("androidx.fragment:fragment:1.9.2")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
