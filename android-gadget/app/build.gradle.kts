plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
 namespace="com.ilsungtech.productiongadget"; compileSdk=35
 defaultConfig {
  applicationId="com.ilsungtech.productiongadget"; minSdk=26; targetSdk=35; versionCode=1; versionName="1.0.0"
  buildConfigField("String","SUPABASE_URL","\"https://otptuwchthyjgvokldbm.supabase.co\"")
  buildConfigField("String","SUPABASE_ANON_KEY","\"${providers.gradleProperty("SUPABASE_ANON_KEY").orElse("").get()}\"")
 }
 buildFeatures { buildConfig=true }
}