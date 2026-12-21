plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
 namespace="com.ilsungtech.productiongadget"; compileSdk=35
 defaultConfig {
  applicationId="com.ilsungtech.productiongadget"; minSdk=26; targetSdk=35; versionCode=1; versionName="1.0.0"
  buildConfigField("String","SUPABASE_URL","\"https://otptuwchthyjgvokldbm.supabase.co\"")
  buildConfigField("String","SUPABASE_ANON_KEY","\"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im90cHR1d2NodGh5amd2b2tsZGJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwOTA4MzEsImV4cCI6MjExMjY2NjgzMX0.nSXgwory4cmv2vA7oD2nUiU7lFGfu7LG2EuuFy-PlPM\"")
 }
 compileOptions { sourceCompatibility=JavaVersion.VERSION_17; targetCompatibility=JavaVersion.VERSION_17 }
 kotlinOptions { jvmTarget="17" }
 buildFeatures { buildConfig=true }
}
dependencies { implementation("androidx.security:security-crypto:1.1.0-alpha06") }
