plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val liveSyncUrl: String =
    (project.findProperty("SORAKA_LIVE_URL") as String?)
        ?: "https://ais-pre-gjqjnr2cthboeumec65nxa-247232385673.asia-northeast1.run.app"

val fallbackSyncUrl: String =
    (project.findProperty("SORAKA_FALLBACK_URL") as String?)
        ?: "https://ais-dev-gjqjnr2cthboeumec65nxa-247232385673.asia-northeast1.run.app"

android {
    namespace = "tv.soraka.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "tv.soraka.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 19
        versionName = "2.4.0"

        buildConfigField("String", "SORAKA_LIVE_URL", "\"$liveSyncUrl\"")
        buildConfigField("String", "SORAKA_FALLBACK_URL", "\"$fallbackSyncUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.getByName("debug")
        }
        debug {
            applicationIdSuffix = ""
            isDebuggable = true
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }

    applicationVariants.all {
        val variant = this
        outputs.all {
            val outputImpl = this as com.android.build.gradle.internal.api.BaseVariantOutputImpl
            outputImpl.outputFileName = "soraka.tv-v${variant.versionName}-${variant.buildType.name}.apk"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("com.google.android.material:material:1.12.0")
}
